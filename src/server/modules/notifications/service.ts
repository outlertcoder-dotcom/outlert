import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { NotificationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { safeInternalPath } from "@/lib/url";
import { db, type Tx } from "@/server/db/client";
import { mail } from "@/server/mail";
import { NOTIFICATION_DEFAULTS, type NotificationChannelPrefs, type NotificationDTO, type NotifyInput } from "./types";

type Client = typeof db | Tx;

const MAX_PAGE = 50;

function toDTO(n: {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDTO {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    href: n.href,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  };
}

/** Effective channel preferences for one type (stored row, else defaults; locked channels forced on). */
export async function getPreference(
  userId: string,
  type: NotificationType,
  client: Client = db,
): Promise<NotificationChannelPrefs> {
  const row = await client.notificationPreference.findUnique({ where: { userId_type: { userId, type } } });
  const def = NOTIFICATION_DEFAULTS[type];
  const prefs = row
    ? { inApp: row.inApp, email: row.email, push: row.push }
    : { inApp: def.inApp, email: def.email, push: def.push };
  if (def.lockedInApp) prefs.inApp = true;
  return prefs;
}

/** All types with effective preferences, for the settings screen. */
export async function listPreferences(userId: string) {
  const rows = await db.notificationPreference.findMany({ where: { userId } });
  const byType = new Map(rows.map((r) => [r.type, r]));
  return (Object.keys(NOTIFICATION_DEFAULTS) as NotificationType[]).map((type) => {
    const def = NOTIFICATION_DEFAULTS[type];
    const row = byType.get(type);
    return {
      type,
      label: def.label,
      description: def.description,
      audience: def.audience,
      lockedInApp: Boolean(def.lockedInApp),
      inApp: def.lockedInApp ? true : (row?.inApp ?? def.inApp),
      email: row?.email ?? def.email,
      push: row?.push ?? def.push,
    };
  });
}

export async function setPreference(userId: string, type: NotificationType, prefs: Partial<NotificationChannelPrefs>) {
  const def = NOTIFICATION_DEFAULTS[type];
  if (def.lockedInApp && prefs.inApp === false) {
    throw new AppError("VALIDATION", "Security and moderation notices can't be turned off in the app.");
  }
  const current = await getPreference(userId, type);
  const next = { ...current, ...prefs };
  await db.notificationPreference.upsert({
    where: { userId_type: { userId, type } },
    create: { userId, type, ...next },
    update: next,
  });
  return next;
}

/**
 * Create an in-app notification (and send email if the user opted in).
 *
 * - Idempotent when `dedupeKey` is set: a second call returns null.
 * - Pass a transaction client to create the row atomically with your change;
 *   email is only attempted when NOT inside a transaction (call `deliverEmail`
 *   after commit in that case), so we never email about rolled-back work.
 * - Email failures are logged and never fail the caller.
 */
export async function notify(input: NotifyInput, client: Client = db): Promise<NotificationDTO | null> {
  const prefs = await getPreference(input.userId, input.type, client);
  if (!prefs.inApp && !prefs.email) return null;

  const href = input.href ? safeInternalPath(input.href, "") || null : null;
  let created;
  try {
    created = await client.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title.slice(0, 160),
        body: input.body?.slice(0, 1000),
        href,
        data: (input.data ?? undefined) as Prisma.InputJsonValue | undefined,
        dedupeKey: input.dedupeKey,
        // Email-only preference: keep the record for auditing but mark it read so it doesn't show as unread.
        readAt: prefs.inApp ? null : new Date(),
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null; // duplicate dedupeKey
    throw e;
  }

  const inTransaction = client !== db;
  if (prefs.email && !inTransaction) {
    await deliverEmail(created.id);
  }
  return toDTO(created);
}

/** Fan-out helper: same notification to many users (e.g. followers). Skips duplicates. */
export async function notifyMany(userIds: string[], input: Omit<NotifyInput, "userId">) {
  let delivered = 0;
  for (const userId of userIds) {
    const n = await notify({ ...input, userId, dedupeKey: input.dedupeKey });
    if (n) delivered++;
  }
  return delivered;
}

/** Send the email version of a stored notification. Never throws. */
export async function deliverEmail(notificationId: string): Promise<boolean> {
  try {
    const n = await db.notification.findUnique({
      where: { id: notificationId },
      include: { user: { select: { email: true, emailVerified: true, status: true } } },
    });
    if (!n || !n.user.emailVerified || n.user.status !== "ACTIVE") return false;
    await mail.notification({ email: n.user.email }, n);
    return true;
  } catch (e) {
    console.error("[notifications] email delivery failed", { notificationId, error: e });
    return false;
  }
}

export async function listForUser(
  userId: string,
  opts: { cursor?: string; limit?: number; unreadOnly?: boolean } = {},
): Promise<{ items: NotificationDTO[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), MAX_PAGE);
  const rows = await db.notification.findMany({
    where: { userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    select: { id: true, type: true, title: true, body: true, href: true, readAt: true, createdAt: true },
  });
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(toDTO);
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}

export function unreadCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

/** Marks only notifications that belong to `userId` (other users' ids are ignored). */
export async function markRead(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { count } = await db.notification.updateMany({
    where: { userId, id: { in: ids.slice(0, MAX_PAGE) }, readAt: null },
    data: { readAt: new Date() },
  });
  return count;
}

export async function markAllRead(userId: string): Promise<number> {
  const { count } = await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return count;
}

/** Retention: delete read notifications older than `days` (run from cron). */
export async function pruneOld(days = 180): Promise<number> {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const { count } = await db.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: cutoff } } });
  return count;
}
