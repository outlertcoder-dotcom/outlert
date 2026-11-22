import "server-only";
import { db } from "@/server/db/client";
import { deliverEmail } from "@/server/modules/notifications/service";
import { NOTIFICATION_DEFAULTS } from "@/server/modules/notifications/types";
import { formatMoney } from "@/lib/money";
import { dealPathSegment } from "@/lib/slug";

/**
 * Tells followers about a deal the first time it goes live. Batched: one
 * createMany per 1,000 followers, honoring each follower's preferences.
 * Idempotent via dedupeKey `newdeal:<dealId>:<userId>`.
 */
export async function fanOutNewDeal(dealId: string, batchSize = 1000): Promise<number> {
  const deal = await db.deal.findUnique({
    where: { id: dealId },
    select: { id: true, slug: true, shortId: true, title: true, status: true, dealPrice: true, currency: true, offerSummary: true, channelId: true, channel: { select: { name: true, handle: true, ownerId: true } } },
  });
  if (!deal || deal.status !== "PUBLISHED") return 0;
  const defaults = NOTIFICATION_DEFAULTS.NEW_DEAL_FROM_FOLLOWED;
  const price = deal.dealPrice !== null ? formatMoney(deal.dealPrice.toString(), deal.currency) : deal.offerSummary;
  const title = `${deal.channel.name} posted a new deal`;
  const body = price ? `${deal.title} · ${price}` : deal.title;
  const href = `/deals/${dealPathSegment(deal.slug, deal.shortId)}`;

  let cursor: string | undefined;
  let delivered = 0;
  for (;;) {
    const follows = await db.follow.findMany({
      where: { channelId: deal.channelId, user: { status: "ACTIVE" }, userId: { not: deal.channel.ownerId } },
      select: { userId: true },
      orderBy: { userId: "asc" },
      take: batchSize,
      ...(cursor ? { cursor: { userId_channelId: { userId: cursor, channelId: deal.channelId } }, skip: 1 } : {}),
    });
    if (follows.length === 0) break;
    const ids = follows.map((f) => f.userId);
    const prefs = await db.notificationPreference.findMany({ where: { userId: { in: ids }, type: "NEW_DEAL_FROM_FOLLOWED" }, select: { userId: true, inApp: true, email: true } });
    const byUser = new Map(prefs.map((p) => [p.userId, p]));
    const rows = ids
      .map((userId) => ({ userId, pref: byUser.get(userId) ?? { inApp: defaults.inApp, email: defaults.email } }))
      .filter((r) => r.pref.inApp || r.pref.email);
    // Who already got this one (re-runs must not email twice).
    const already = new Set(
      (await db.notification.findMany({ where: { userId: { in: rows.map((r) => r.userId) }, dedupeKey: { startsWith: `newdeal:${deal.id}:` } }, select: { userId: true } })).map((n) => n.userId),
    );
    const { count } = await db.notification.createMany({
      data: rows.map((r) => ({ userId: r.userId, type: "NEW_DEAL_FROM_FOLLOWED" as const, title, body, href, dedupeKey: `newdeal:${deal.id}:${r.userId}`, readAt: r.pref.inApp ? null : new Date(), data: { dealId: deal.id, channel: deal.channel.handle } })),
      skipDuplicates: true,
    });
    delivered += count;
    // Email is opt-in for this type; send to the few who asked.
    const emailUsers = rows.filter((r) => r.pref.email && !already.has(r.userId)).map((r) => r.userId);
    if (emailUsers.length) {
      const created = await db.notification.findMany({ where: { userId: { in: emailUsers }, dedupeKey: { in: emailUsers.map((u) => `newdeal:${deal.id}:${u}`) } }, select: { id: true } });
      for (const n of created) await deliverEmail(n.id);
    }
    cursor = follows[follows.length - 1]?.userId;
    if (follows.length < batchSize) break;
  }
  return delivered;
}
