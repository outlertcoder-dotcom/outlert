import "server-only";
import { formatDateTime } from "@/lib/time";
import { dealPathSegment } from "@/lib/slug";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";
import { invalidateDeal, syncActiveDealCount } from "./manage";

/**
 * Cron: mark deals whose end date passed as EXPIRED (PUBLISHED and PAUSED).
 * Public queries already hide them by date; this makes status, counts and the
 * seller's dashboard agree, and tells the seller. Idempotent.
 */
export async function expireDeals(now = new Date(), limit = 500): Promise<number> {
  const due = await db.deal.findMany({
    where: { deletedAt: null, status: { in: ["PUBLISHED", "PAUSED"] }, expiresAt: { lte: now } },
    select: { id: true, shortId: true, slug: true, title: true, channelId: true, channel: { select: { handle: true, ownerId: true } } },
    take: limit,
  });
  for (const d of due) {
    const { count } = await db.deal.updateMany({ where: { id: d.id, status: { in: ["PUBLISHED", "PAUSED"] } }, data: { status: "EXPIRED", statusChangedAt: now } });
    if (!count) continue;
    await notify({
      userId: d.channel.ownerId,
      type: "SYSTEM_ANNOUNCEMENT",
      title: `Your deal ended: ${d.title}`.slice(0, 160),
      body: "Renew it with a new end date if the offer is still on.",
      href: `/business/deals?tab=expired`,
      dedupeKey: `expired:${d.id}:${now.toISOString().slice(0, 10)}`,
    }).catch(() => undefined);
    invalidateDeal(d.shortId, d.channel.handle);
  }
  for (const channelId of new Set(due.map((d) => d.channelId))) await syncActiveDealCount(channelId);
  return due.length;
}

/** Cron (hourly): remind people who saved a deal that ends within 24 hours. Once per user per deal. */
export async function savedDealReminders(now = new Date()): Promise<number> {
  const soon = await db.savedDeal.findMany({
    where: {
      deal: { deletedAt: null, status: "PUBLISHED", isHiddenPendingReview: false, expiresAt: { gt: now, lte: new Date(now.getTime() + 24 * 3_600_000) } },
      user: { status: "ACTIVE" },
    },
    select: { userId: true, deal: { select: { id: true, title: true, slug: true, shortId: true, expiresAt: true } } },
    take: 5000,
  });
  let sent = 0;
  for (const s of soon) {
    const n = await notify({
      userId: s.userId,
      type: "SAVED_DEAL_EXPIRING",
      title: `Ending soon: ${s.deal.title}`.slice(0, 160),
      body: s.deal.expiresAt ? `Ends ${formatDateTime(s.deal.expiresAt)}.` : undefined,
      href: `/deals/${dealPathSegment(s.deal.slug, s.deal.shortId)}`,
      dedupeKey: `expiring:${s.deal.id}`,
    }).catch(() => null);
    if (n) sent++;
  }
  return sent;
}
