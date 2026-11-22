import "server-only";
import { parseDay, toDay } from "@/lib/analytics/range";
import { db } from "@/server/db/client";

/**
 * Daily rollups from raw events (idempotent: recomputes and overwrites a day).
 * Raw events are kept for `analytics.rawRetentionDays` (default 90); rollups are
 * kept forever so history survives pruning.
 */
export async function rollupDay(day: string): Promise<{ deals: number; channels: number }> {
  const from = parseDay(day);
  const to = new Date(from.getTime() + 86_400_000);
  const deals = await db.$executeRaw`
    INSERT INTO "DealDailyStat" ("dealId","date","impressions","views","uniqueViewers","outboundClicks","affiliateClicks","contactClicks","directionClicks","couponCopies","saves","shares")
    SELECT e."dealId", ${from}::date,
      count(*) FILTER (WHERE e.type = 'IMPRESSION'),
      count(*) FILTER (WHERE e.type = 'VIEW'),
      count(DISTINCT e."visitorId") FILTER (WHERE e.type = 'VIEW'),
      count(*) FILTER (WHERE e.type = 'OUTBOUND_CLICK'),
      count(*) FILTER (WHERE e.type = 'AFFILIATE_CLICK'),
      count(*) FILTER (WHERE e.type = 'CONTACT_CLICK'),
      count(*) FILTER (WHERE e.type = 'DIRECTIONS_CLICK'),
      count(*) FILTER (WHERE e.type = 'COUPON_COPY'),
      count(*) FILTER (WHERE e.type = 'SAVE'),
      count(*) FILTER (WHERE e.type = 'SHARE')
    FROM "AnalyticsEvent" e
    JOIN "Deal" d ON d.id = e."dealId"
    WHERE e."createdAt" >= ${from} AND e."createdAt" < ${to} AND e."dealId" IS NOT NULL
    GROUP BY e."dealId"
    ON CONFLICT ("dealId","date") DO UPDATE SET
      "impressions" = EXCLUDED."impressions", "views" = EXCLUDED."views", "uniqueViewers" = EXCLUDED."uniqueViewers",
      "outboundClicks" = EXCLUDED."outboundClicks", "affiliateClicks" = EXCLUDED."affiliateClicks", "contactClicks" = EXCLUDED."contactClicks",
      "directionClicks" = EXCLUDED."directionClicks", "couponCopies" = EXCLUDED."couponCopies", "saves" = EXCLUDED."saves", "shares" = EXCLUDED."shares"`;

  const channels = await db.$executeRaw`
    INSERT INTO "ChannelDailyStat" ("channelId","date","followersGained","followersLost","followerTotal","profileViews")
    SELECT c.id, ${from}::date,
      coalesce(ev.gained, 0), coalesce(ev.lost, 0),
      (SELECT count(*) FROM "Follow" f WHERE f."channelId" = c.id AND f."createdAt" < ${to}),
      coalesce(ev.views, 0)
    FROM "Channel" c
    JOIN (
      SELECT "channelId",
        count(*) FILTER (WHERE type = 'FOLLOW') AS gained,
        count(*) FILTER (WHERE type = 'UNFOLLOW') AS lost,
        count(*) FILTER (WHERE type = 'CHANNEL_VIEW') AS views
      FROM "AnalyticsEvent"
      WHERE "createdAt" >= ${from} AND "createdAt" < ${to} AND "channelId" IS NOT NULL AND type IN ('FOLLOW','UNFOLLOW','CHANNEL_VIEW')
      GROUP BY "channelId"
    ) ev ON ev."channelId" = c.id
    ON CONFLICT ("channelId","date") DO UPDATE SET
      "followersGained" = EXCLUDED."followersGained", "followersLost" = EXCLUDED."followersLost",
      "followerTotal" = EXCLUDED."followerTotal", "profileViews" = EXCLUDED."profileViews"`;

  await db.$executeRaw`
    INSERT INTO "PlatformDailyStat" ("date","newUsers","activeUsers","uniqueVisitors","newChannels","dealsPublished","impressions","views","outboundClicks","affiliateClicks","contactClicks","saves","shares","follows","updatedAt")
    SELECT ${from}::date,
      (SELECT count(*) FROM "User" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}),
      (SELECT count(DISTINCT u) FROM (
         SELECT "userId" AS u FROM "AnalyticsEvent" WHERE "createdAt" >= ${from} AND "createdAt" < ${to} AND "userId" IS NOT NULL
         UNION SELECT "userId" FROM "Session" WHERE "updatedAt" >= ${from} AND "createdAt" < ${to}) a),
      (SELECT count(DISTINCT "visitorId") FROM "AnalyticsEvent" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}),
      (SELECT count(*) FROM "Channel" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}),
      (SELECT count(*) FROM "Deal" WHERE "firstPublishedAt" >= ${from} AND "firstPublishedAt" < ${to}),
      count(*) FILTER (WHERE type = 'IMPRESSION'),
      count(*) FILTER (WHERE type = 'VIEW'),
      count(*) FILTER (WHERE type = 'OUTBOUND_CLICK'),
      count(*) FILTER (WHERE type = 'AFFILIATE_CLICK'),
      count(*) FILTER (WHERE type IN ('CONTACT_CLICK','DIRECTIONS_CLICK')),
      count(*) FILTER (WHERE type = 'SAVE'),
      count(*) FILTER (WHERE type = 'SHARE'),
      count(*) FILTER (WHERE type = 'FOLLOW'),
      now()
    FROM "AnalyticsEvent" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}
    ON CONFLICT ("date") DO UPDATE SET
      "newUsers" = EXCLUDED."newUsers", "activeUsers" = EXCLUDED."activeUsers", "uniqueVisitors" = EXCLUDED."uniqueVisitors",
      "newChannels" = EXCLUDED."newChannels", "dealsPublished" = EXCLUDED."dealsPublished", "impressions" = EXCLUDED."impressions",
      "views" = EXCLUDED."views", "outboundClicks" = EXCLUDED."outboundClicks", "affiliateClicks" = EXCLUDED."affiliateClicks",
      "contactClicks" = EXCLUDED."contactClicks", "saves" = EXCLUDED."saves", "shares" = EXCLUDED."shares", "follows" = EXCLUDED."follows",
      "updatedAt" = now()`;
  return { deals, channels };
}

/** Cron (hourly): today so far + yesterday (late events). */
export async function rollupRecent(now = new Date()) {
  const today = toDay(now);
  const yesterday = toDay(new Date(now.getTime() - 86_400_000));
  await rollupDay(yesterday);
  return rollupDay(today);
}

/** Cron (daily): drop raw events past retention. Rollups stay. */
export async function pruneRawEvents(retentionDays: number, now = new Date()) {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  // Make sure the days about to lose their raw events are rolled up first.
  await rollupDay(toDay(new Date(cutoff.getTime() - 86_400_000)));
  return db.analyticsEvent.deleteMany({ where: { createdAt: { lt: cutoff } } }).then((r) => r.count);
}
