import "server-only";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";

/** A deal waiting longer than this is "stale" and triggers the daily reminder. */
export const STALE_REVIEW_HOURS = 12;

const QUEUE_HREF = "/admin/moderation";

/** Active staff who can work the review queue: every owner, plus admins granted DEALS_MODERATE. */
export async function moderatorIds(): Promise<string[]> {
  const now = new Date();
  const rows = await db.user.findMany({
    where: {
      deletedAt: null,
      emailVerified: true,
      OR: [{ status: "ACTIVE" }, { status: "SUSPENDED", suspendedUntil: { lte: now } }],
      AND: [{ OR: [{ platformRole: "OWNER" }, { platformRole: "ADMIN", adminGrants: { some: { permission: "DEALS_MODERATE" } } }] }],
    },
    select: { id: true },
    take: 200,
  });
  return rows.map((r) => r.id);
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * A deal just entered the review queue. Moderators get at most one of these per UTC day
 * (deduped), so a busy day doesn't flood their inbox. Never throws.
 */
export async function alertDealSubmitted(dealId: string, now = new Date()): Promise<number> {
  try {
    const deal = await db.deal.findUnique({ where: { id: dealId }, select: { title: true, status: true, channel: { select: { name: true } } } });
    if (!deal || deal.status !== "PENDING_REVIEW") return 0;
    const ids = await moderatorIds();
    let sent = 0;
    for (const userId of ids) {
      const n = await notify({
        userId,
        type: "MODERATION_QUEUE",
        title: "A deal is waiting for review",
        body: `“${deal.title}” from ${deal.channel.name}. More may follow today; open the queue to see them all.`.slice(0, 300),
        href: QUEUE_HREF,
        dedupeKey: `modq:new:${day(now)}`,
      }).catch(() => null);
      if (n) sent++;
    }
    return sent;
  } catch (e) {
    console.error("[moderation] submit alert failed", e);
    return 0;
  }
}

/**
 * Cron (daily): remind moderators while any deal has waited more than STALE_REVIEW_HOURS.
 * Once per moderator per day. Returns the number of notifications sent.
 */
export async function remindStaleReviews(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_REVIEW_HOURS * 3_600_000);
  const where = { status: "PENDING_REVIEW" as const, deletedAt: null, statusChangedAt: { lte: cutoff } };
  const [count, oldest] = await Promise.all([
    db.deal.count({ where }),
    db.deal.findFirst({ where, orderBy: { statusChangedAt: "asc" }, select: { statusChangedAt: true } }),
  ]);
  if (!count || !oldest) return 0;
  const hours = Math.floor((now.getTime() - oldest.statusChangedAt.getTime()) / 3_600_000);
  const waited = hours >= 48 ? `${Math.floor(hours / 24)} days` : `${hours} hours`;
  let sent = 0;
  for (const userId of await moderatorIds()) {
    const n = await notify({
      userId,
      type: "MODERATION_QUEUE",
      title: count === 1 ? "1 deal has waited over 12 hours for review" : `${count} deals have waited over 12 hours for review`,
      body: `The oldest has waited ${waited}. Sellers can't go live until they're reviewed.`,
      href: QUEUE_HREF,
      dedupeKey: `modq:stale:${day(now)}`,
    }).catch(() => null);
    if (n) sent++;
  }
  return sent;
}
