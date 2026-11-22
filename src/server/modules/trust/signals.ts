import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/db/client";

export type TrustSignals = {
  verified: boolean;
  since: string;
  liveDeals: number;
  totalDeals: number;
  followers: number;
  isNew: boolean;
  clean90: boolean;
  business: boolean;
};

/**
 * Public trust indicators for a channel (Phase 9). Only positive facts are shown;
 * a missing badge is the signal — we never display a seller's moderation record.
 * Cached per channel for 10 minutes.
 */
export async function trustSignals(channelId: string): Promise<TrustSignals | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  cacheTag(`trust:${channelId}`);
  const since90 = new Date(Date.now() - 90 * 86_400_000);
  const c = await db.channel.findUnique({ where: { id: channelId }, select: { verificationStatus: true, createdAt: true, activeDealCount: true, followerCount: true, trustLevel: true, kind: true, _count: { select: { deals: { where: { firstPublishedAt: { not: null }, deletedAt: null } } } } } });
  if (!c) return null;
  const strikes = await db.moderationAction.count({ where: { channelId, type: { in: ["REMOVE_DEAL", "WARN_USER", "SUSPEND_CHANNEL"] }, createdAt: { gte: since90 }, appeals: { none: { status: "OVERTURNED" } } } });
  return {
    verified: c.verificationStatus === "VERIFIED",
    since: c.createdAt.toISOString(),
    liveDeals: c.activeDealCount,
    totalDeals: c._count.deals,
    followers: c.followerCount,
    isNew: c.trustLevel === "NEW",
    clean90: strikes === 0 && Date.now() - c.createdAt.getTime() > 30 * 86_400_000,
    business: c.kind === "BUSINESS",
  };
}
