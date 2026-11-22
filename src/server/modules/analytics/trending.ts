import "server-only";
import { db } from "@/server/db/client";

/**
 * trending = ln(1 + views + 3·clicks + 4·saves + 5·shares) / (hoursSincePublish + 2)^1.5 × quality
 * Counts use the last 72 h of deduplicated, bot-filtered events. Quality halves the
 * score for deals with open reports. Run every 15 minutes (Vercel Cron).
 */
export async function recomputeTrending(now = new Date()): Promise<number> {
  return db.$executeRaw`
    WITH e AS (
      SELECT "dealId",
        count(*) FILTER (WHERE type = 'VIEW') AS views,
        count(*) FILTER (WHERE type IN ('OUTBOUND_CLICK','AFFILIATE_CLICK','CONTACT_CLICK','DIRECTIONS_CLICK','COUPON_COPY')) AS clicks,
        count(*) FILTER (WHERE type = 'SAVE') AS saves,
        count(*) FILTER (WHERE type = 'SHARE') AS shares
      FROM "AnalyticsEvent"
      WHERE "createdAt" > ${now}::timestamptz - interval '72 hours' AND "dealId" IS NOT NULL
      GROUP BY "dealId"
    ),
    r AS (
      SELECT "dealId", count(*) AS open_reports FROM "Report" WHERE status IN ('OPEN','IN_REVIEW') AND "dealId" IS NOT NULL GROUP BY "dealId"
    )
    UPDATE "Deal" d SET "trendingScore" =
      ln(1 + coalesce(e.views,0) + 3*coalesce(e.clicks,0) + 4*coalesce(e.saves,0) + 5*coalesce(e.shares,0))
      / power(greatest(extract(epoch FROM (${now}::timestamptz - coalesce(d."publishedAt", d."createdAt"))) / 3600, 0) + 2, 1.5)
      * CASE WHEN coalesce(r.open_reports,0) > 0 THEN 0.5 ELSE 1 END
    FROM "Deal" d2
    LEFT JOIN e ON e."dealId" = d2."id"
    LEFT JOIN r ON r."dealId" = d2."id"
    WHERE d."id" = d2."id" AND d."status" = 'PUBLISHED' AND d."deletedAt" IS NULL`;
}
