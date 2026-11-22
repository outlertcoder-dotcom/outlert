import { connection, NextResponse } from "next/server";
import { parseRange, toCsv, toDay } from "@/lib/analytics/range";
import { jsonError } from "@/server/api";
import { requireChannelOwner } from "@/server/auth/guards";
import { channelDailyCsvRows } from "@/server/modules/analytics/reports";
import { enforceRateLimit } from "@/server/ratelimit";

/** GET /business/analytics/export?range=…  → CSV of daily stats per deal (own channel only). */
export async function GET(request: Request) {
  await connection();
  try {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("analytics.export", actor.id);
    const u = new URL(request.url).searchParams;
    const range = parseRange({ range: u.get("range") ?? undefined, from: u.get("from") ?? undefined, to: u.get("to") ?? undefined });
    const rows = await channelDailyCsvRows(channel.id, range);
    const csv = toCsv(
      ["date", "deal", "deal_id", "impressions", "views", "unique_viewers", "website_clicks", "affiliate_clicks", "contact_clicks", "directions_clicks", "coupon_copies", "saves", "shares"],
      rows.map((r) => [toDay(r.date), r.title, r.shortId, r.impressions, r.views, r.uniqueViewers, r.outboundClicks, r.affiliateClicks, r.contactClicks, r.directionClicks, r.couponCopies, r.saves, r.shares]),
    );
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="outlert-${channel.handle}-${range.from}-to-${range.to}.csv"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return jsonError(e, "business/analytics/export");
  }
}
