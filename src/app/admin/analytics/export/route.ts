import { connection, NextResponse } from "next/server";
import { parseRange, toCsv, toDay } from "@/lib/analytics/range";
import { jsonError } from "@/server/api";
import { requirePermission } from "@/server/auth/guards";
import { writeAudit } from "@/server/audit";
import { platformDailyCsvRows } from "@/server/modules/analytics/reports";
import { enforceRateLimit } from "@/server/ratelimit";

/** GET /admin/analytics/export?range=… → platform daily rollups as CSV (ANALYTICS_EXPORT, audited). */
export async function GET(request: Request) {
  await connection();
  try {
    const { actor } = await requirePermission("ANALYTICS_EXPORT");
    await enforceRateLimit("analytics.export", actor.id);
    const u = new URL(request.url).searchParams;
    const range = parseRange({ range: u.get("range") ?? undefined, from: u.get("from") ?? undefined, to: u.get("to") ?? undefined });
    const rows = await platformDailyCsvRows(range);
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "analytics.export_platform", entityType: "Platform", entityId: "analytics", after: { from: range.from, to: range.to } });
    const csv = toCsv(
      ["date", "new_members", "active_members", "unique_visitors", "new_channels", "deals_published", "impressions", "views", "website_clicks", "affiliate_clicks", "contact_clicks", "saves", "shares", "follows"],
      rows.map((r) => [toDay(r.date), r.newUsers, r.activeUsers, r.uniqueVisitors, r.newChannels, r.dealsPublished, r.impressions, r.views, r.outboundClicks, r.affiliateClicks, r.contactClicks, r.saves, r.shares, r.follows]),
    );
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="outlert-platform-${range.from}-to-${range.to}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e, "admin/analytics/export");
  }
}
