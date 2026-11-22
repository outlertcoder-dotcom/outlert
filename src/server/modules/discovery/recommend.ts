import "server-only";
import { inferInterests, rank, type Candidate, type RankingWeights, type Reason } from "@/lib/discovery/score";
import { db } from "@/server/db/client";
import { buildDealWhere, cardSelect, toCard, type NearArea } from "@/server/modules/deals/queries";
import type { DealCard } from "@/server/modules/deals/types";
import { getSetting } from "@/server/modules/settings/service";

/*
 * "For you" (Phase 9). Candidates are live deals in the member's area (plus
 * online deals); signals are explicit + inferred interests, follows, and what
 * they've already seen or saved. Ranking and explanations are pure (lib).
 */

export type ForYouItem = DealCard & { reason: Reason };

async function signalsFor(userId: string, now: Date) {
  const [interests, follows, seen, saved] = await Promise.all([
    db.userInterest.findMany({ where: { userId }, select: { categoryId: true, weight: true, source: true } }),
    db.follow.findMany({ where: { userId }, select: { channelId: true } }),
    db.dealViewHistory.findMany({ where: { userId, viewedAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } }, select: { dealId: true } }),
    db.savedDeal.findMany({ where: { userId }, select: { dealId: true } }),
  ]);
  const map = new Map<string, number>();
  for (const i of interests) map.set(i.categoryId, Math.max(map.get(i.categoryId) ?? 0, i.source === "EXPLICIT" ? 1 : Math.min(1, i.weight)));
  return { interests: map, follows: new Set(follows.map((f) => f.channelId)), exclude: new Set([...seen, ...saved].map((x) => x.dealId)) };
}

/** True when we know enough about the member to personalise (otherwise show trending). */
export async function hasSignals(userId: string) {
  const [i, f] = await Promise.all([db.userInterest.count({ where: { userId } }), db.follow.count({ where: { userId } })]);
  return i + f > 0;
}

export async function forYou(userId: string, area: NearArea | null, opts: { limit?: number; now?: Date } = {}): Promise<ForYouItem[]> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 24;
  const [s, weights, explorationShare, perChannel] = await Promise.all([
    signalsFor(userId, now),
    getSetting<RankingWeights>("ranking.weights"),
    getSetting<number>("ranking.explorationShare"),
    getSetting<number>("ranking.maxPerChannelPerPage"),
  ]);
  const where = await buildDealWhere({}, area, now);
  const select = { ...cardSelect, channelId: true, categoryId: true, trendingScore: true, category: { select: { ...cardSelect.category.select, id: true, parentId: true, parent: { select: { icon: true, name: true } } } }, channel: { select: { ...cardSelect.channel.select, id: true } } } as const;
  // Two candidate pools: the newest and the most engaging. A few hundred rows is plenty.
  const [fresh, hot, followed] = await Promise.all([
    db.deal.findMany({ where, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 250, select }),
    db.deal.findMany({ where, orderBy: [{ trendingScore: "desc" }, { id: "desc" }], take: 120, select }),
    s.follows.size ? db.deal.findMany({ where: { AND: [where, { channelId: { in: [...s.follows] } }] }, orderBy: { publishedAt: "desc" }, take: 60, select }) : Promise.resolve([]),
  ]);
  const rows = new Map([...fresh, ...hot, ...followed].map((r) => [r.id, r]));
  const cards = new Map([...rows.values()].map((r) => [r.id, toCard(r, area?.center)]));
  const candidates: Candidate[] = [...rows.values()].map((r) => ({
    id: r.id,
    channelId: r.channelId,
    channelName: r.channel.name,
    categoryId: r.categoryId,
    categoryName: r.category.name,
    parentCategoryId: r.category.parentId,
    parentCategoryName: r.category.parent?.name ?? null,
    publishedAt: r.publishedAt ?? r.createdAt,
    trendingScore: r.trendingScore,
    discountPercent: r.discountPercent != null ? Number(r.discountPercent) : null,
    distanceMiles: cards.get(r.id)!.isOnline ? null : (cards.get(r.id)!.distanceMiles ?? null),
  }));
  const ranked = rank(candidates, { ...s, radiusMiles: area?.radiusMiles ?? 50 }, weights, { limit, perChannel, explorationShare, seed: `${userId}:${now.toISOString().slice(0, 10)}`, now });
  return ranked.map((x) => ({ ...cards.get(x.id)!, reason: x.reason, why: x.reason.label }));
}

/**
 * Cron: refresh INFERRED interests for members active in the last 60 days from
 * views, outbound clicks and saves. Explicit choices are never touched.
 */
export async function refreshInferredInterests(now = new Date(), batch = 500) {
  const since = new Date(now.getTime() - 60 * 86_400_000);
  const users = await db.user.findMany({ where: { deletedAt: null, lastActiveAt: { gte: since } }, select: { id: true }, take: batch, orderBy: { lastActiveAt: "desc" } });
  let updated = 0;
  for (const { id } of users) {
    const [views, saves, clicks] = await Promise.all([
      db.dealViewHistory.findMany({ where: { userId: id, viewedAt: { gte: since } }, select: { viewedAt: true, deal: { select: { categoryId: true, category: { select: { parentId: true } } } } }, take: 500 }),
      db.savedDeal.findMany({ where: { userId: id, createdAt: { gte: since } }, select: { createdAt: true, deal: { select: { categoryId: true, category: { select: { parentId: true } } } } }, take: 300 }),
      db.analyticsEvent.findMany({ where: { userId: id, type: { in: ["OUTBOUND_CLICK", "AFFILIATE_CLICK", "CONTACT_CLICK", "DIRECTIONS_CLICK"] }, createdAt: { gte: since }, dealId: { not: null } }, select: { createdAt: true, deal: { select: { categoryId: true, category: { select: { parentId: true } } } } }, take: 300 }),
    ]);
    const events = [
      ...views.map((v) => ({ kind: "view" as const, at: v.viewedAt, categoryId: v.deal.categoryId, parentCategoryId: v.deal.category.parentId })),
      ...saves.map((v) => ({ kind: "save" as const, at: v.createdAt, categoryId: v.deal.categoryId, parentCategoryId: v.deal.category.parentId })),
      ...clicks.flatMap((v) => (v.deal ? [{ kind: "click" as const, at: v.createdAt, categoryId: v.deal.categoryId, parentCategoryId: v.deal.category.parentId }] : [])),
    ];
    const inferred = inferInterests(events, now);
    const explicit = new Set((await db.userInterest.findMany({ where: { userId: id, source: "EXPLICIT" }, select: { categoryId: true } })).map((x) => x.categoryId));
    await db.$transaction([
      db.userInterest.deleteMany({ where: { userId: id, source: "INFERRED", categoryId: { notIn: [...inferred.keys()] } } }),
      ...[...inferred]
        .filter(([cat]) => !explicit.has(cat))
        .map(([categoryId, weight]) => db.userInterest.upsert({ where: { userId_categoryId: { userId: id, categoryId } }, create: { userId: id, categoryId, weight, source: "INFERRED" }, update: { weight } })),
    ]);
    updated++;
  }
  return { users: updated };
}
