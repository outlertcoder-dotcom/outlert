import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { maskIp, summarizeUserAgent } from "@/lib/user-agent";
import type { ProfileInput } from "@/lib/validation/account";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { mail } from "@/server/mail";
import { usesPostalCode } from "@/lib/geo";
import { requireCityIn } from "@/server/modules/geo/cities";
import { lookupPostalCode } from "@/server/modules/geo/service";

export type AccountOverview = Awaited<ReturnType<typeof getAccountOverview>>;

/** Everything the account pages need about the signed-in user, in one round trip set. */
export async function getAccountOverview(userId: string) {
  const [user, accounts, channel, unread, interests] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        emailVerified: true,
        platformRole: true,
        countryCode: true,
        postalCode: true,
        cityId: true,
        cityRef: { select: { id: true, name: true, countryCode: true, admin1Code: true, admin1Name: true, latitude: true, longitude: true, timezone: true } },
        timeZone: true,
        locale: true,
        twoFactorEnabled: true,
        createdAt: true,
      },
    }),
    db.account.findMany({ where: { userId }, select: { id: true, providerId: true, createdAt: true } }),
    db.channel.findFirst({
      where: { ownerId: userId, deletedAt: null },
      select: {
        id: true,
        handle: true,
        name: true,
        status: true,
        kind: true,
        trustLevel: true,
        verificationStatus: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    db.notification.count({ where: { userId, readAt: null } }),
    db.userInterest.count({ where: { userId, source: "EXPLICIT" } }),
  ]);
  return {
    user,
    hasPassword: accounts.some((a) => a.providerId === "credential"),
    linkedProviders: accounts.filter((a) => a.providerId !== "credential").map((a) => a.providerId),
    /** Better Auth account row ids, needed to unlink a provider. */
    linkedAccounts: accounts
      .filter((a) => a.providerId !== "credential")
      .map((a) => ({ id: a.id, providerId: a.providerId })),
    channel,
    unreadNotifications: unread,
    interestCount: interests,
  };
}

export async function updateProfile(userId: string, input: ProfileInput) {
  const before = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, countryCode: true, postalCode: true, cityId: true, timeZone: true },
  });
  const city = input.cityId !== null ? await requireCityIn(input.countryCode, input.cityId) : null;
  const after = {
    name: input.name,
    countryCode: input.countryCode,
    postalCode: input.postalCode === "" || !usesPostalCode(input.countryCode) ? null : input.postalCode.toUpperCase(),
    cityId: city?.id ?? null,
    timeZone: input.timeZone === "" ? null : input.timeZone,
  };
  // Home location for "near you": the city's centre, else the postal code's.
  const place = city ? { lat: Number(city.latitude), lng: Number(city.longitude) } : after.postalCode ? await lookupPostalCode(after.countryCode, after.postalCode) : null;
  await db.user.update({ where: { id: userId }, data: { ...after, latitude: place?.lat ?? null, longitude: place?.lng ?? null } });
  return { before, after };
}

export async function getInterestIds(userId: string): Promise<string[]> {
  const rows = await db.userInterest.findMany({ where: { userId, source: "EXPLICIT" }, select: { categoryId: true } });
  return rows.map((r) => r.categoryId);
}

/** Replace the user's explicit interests. Unknown or inactive categories are rejected. */
export async function setInterests(userId: string, categoryIds: string[]) {
  const valid = await db.category.findMany({
    where: { id: { in: categoryIds }, isActive: true },
    select: { id: true },
  });
  if (valid.length !== categoryIds.length)
    throw new AppError("VALIDATION", "One of those categories is no longer available.");
  await db.$transaction([
    db.userInterest.deleteMany({ where: { userId, source: "EXPLICIT", categoryId: { notIn: categoryIds } } }),
    ...categoryIds.map((categoryId) =>
      db.userInterest.upsert({
        where: { userId_categoryId: { userId, categoryId } },
        create: { userId, categoryId, source: "EXPLICIT", weight: 5 },
        update: { source: "EXPLICIT", weight: 5 },
      }),
    ),
  ]);
  return categoryIds.length;
}

export type SessionRow = {
  id: string;
  label: string;
  device: "mobile" | "tablet" | "desktop";
  ip: string | null;
  createdAt: string;
  lastActiveAt: string;
  current: boolean;
};

export async function listSessions(userId: string, currentSessionId: string): Promise<SessionRow[]> {
  const rows = await db.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, updatedAt: true },
    take: 50,
  });
  return rows
    .map((r) => {
      const ua = summarizeUserAgent(r.userAgent);
      return {
        id: r.id,
        label: ua.label,
        device: ua.device,
        ip: maskIp(r.ipAddress),
        createdAt: r.createdAt.toISOString(),
        lastActiveAt: r.updatedAt.toISOString(),
        current: r.id === currentSessionId,
      };
    })
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** Revoke one of the caller's own sessions (never the current one: use sign out for that). */
export async function revokeSession(userId: string, sessionId: string, currentSessionId: string) {
  if (sessionId === currentSessionId) throw new AppError("INVALID_STATE", "Use “Sign out” to end this session.");
  const { count } = await db.session.deleteMany({ where: { id: sessionId, userId } });
  if (count === 0) throw new AppError("NOT_FOUND");
  return count;
}

export async function revokeOtherSessions(userId: string, currentSessionId: string) {
  const { count } = await db.session.deleteMany({ where: { userId, id: { not: currentSessionId } } });
  return count;
}

/**
 * Self-service account deletion (soft delete + anonymization):
 * - blocks the last active owner (DB trigger -> LAST_OWNER),
 * - deactivates the user's channels,
 * - frees the email for future sign-ups, strips personal fields,
 * - deletes sessions, credentials, OAuth links, 2FA secrets and personal lists,
 * - keeps moderation/audit history (actor references remain to a deactivated row).
 * Hard erasure of the anonymized row runs as a retention job (Phase 10).
 */
export async function deleteAccount(userId: string, meta: { ip?: string | null; userAgent?: string | null } = {}) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, email: true, name: true, platformRole: true },
  });
  const now = new Date();
  try {
    await db.$transaction(async (tx) => {
      await tx.channel.updateMany({
        where: { ownerId: userId, deletedAt: null },
        data: { status: "DEACTIVATED", deletedAt: now },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          status: "DEACTIVATED",
          deletedAt: now,
          email: `deleted+${userId}@deleted.invalid`,
          name: "Deleted user",
          image: null,
          postalCode: null,
          latitude: null,
          longitude: null,
          timeZone: null,
          twoFactorEnabled: false,
        },
      });
      await tx.session.deleteMany({ where: { userId } });
      await tx.account.deleteMany({ where: { userId } });
      await tx.twoFactor.deleteMany({ where: { userId } });
      await tx.verification.deleteMany({ where: { identifier: { contains: user.email } } });
      await tx.savedDeal.deleteMany({ where: { userId } });
      await tx.follow.deleteMany({ where: { userId } });
      await tx.dealCollection.deleteMany({ where: { userId } });
      await tx.dealViewHistory.deleteMany({ where: { userId } });
      await tx.searchHistory.deleteMany({ where: { userId } });
      await tx.userInterest.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.adminGrant.deleteMany({ where: { userId } });
      await writeAudit(
        {
          actorId: userId,
          actorRole: user.platformRole,
          action: "user.delete_self",
          entityType: "User",
          entityId: userId,
          after: { status: "DEACTIVATED" },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
  } catch (e) {
    if (e instanceof Error && /last active owner/.test(e.message)) {
      throw new AppError(
        "LAST_OWNER",
        "You're the only owner. Make another person an owner before deleting your account.",
      );
    }
    throw e;
  }
  try {
    await mail.accountDeleted(user.email, user.name);
  } catch (e) {
    console.error("[account] deletion email failed", e);
  }
}

/** Portable copy of the user's personal data (no secrets, hashes or tokens). */
export async function exportAccountData(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      image: true,
      createdAt: true,
      countryCode: true,
      postalCode: true,
      timeZone: true,
      locale: true,
      twoFactorEnabled: true,
      accounts: { select: { providerId: true, createdAt: true } },
      sessions: { select: { createdAt: true, updatedAt: true, userAgent: true, ipAddress: true, expiresAt: true } },
      channels: {
        where: { deletedAt: null },
        select: { handle: true, name: true, kind: true, createdAt: true, description: true },
      },
      follows: { select: { createdAt: true, channel: { select: { handle: true, name: true } } } },
      savedDeals: { select: { createdAt: true, deal: { select: { title: true, shortId: true } } } },
      collections: {
        select: {
          name: true,
          description: true,
          isPublic: true,
          createdAt: true,
          items: { select: { deal: { select: { title: true } } } },
        },
      },
      viewHistory: { select: { viewedAt: true, deal: { select: { title: true } } } },
      searches: { select: { query: true, createdAt: true } },
      interests: { select: { source: true, weight: true, category: { select: { name: true } } } },
      notifications: { select: { type: true, title: true, body: true, createdAt: true, readAt: true } },
      notificationPrefs: { select: { type: true, inApp: true, email: true, push: true } },
      reports: { select: { reason: true, details: true, status: true, createdAt: true } },
    },
  });
  return {
    format: "outlert-account-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: JSON.parse(
      JSON.stringify(user, (_k, v) =>
        typeof v === "bigint" ? v.toString() : v instanceof Prisma.Decimal ? v.toString() : v,
      ),
    ),
  };
}

/** Display preferences used across account pages. */
export async function getDisplayPrefs(
  userId: string,
): Promise<{ timeZone: string | null; locale: string; countryCode: string }> {
  return db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timeZone: true, locale: true, countryCode: true },
  });
}
