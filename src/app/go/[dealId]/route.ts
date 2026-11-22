import { connection, NextResponse } from "next/server";
import { siteConfig } from "@/config/site";
import { validateOutboundUrl } from "@/lib/url";
import { getViewer } from "@/server/auth/guards";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { clientIp } from "@/server/http";
import { isOwnDeal, recordEvents, requestContext } from "@/server/modules/analytics/events";

/**
 * GET /go/{shortId}[?to=directions][&s=surface]
 * Records the outbound click, then 302-redirects to the URL STORED on the deal.
 * There is no URL parameter, so this can't be used as an open redirect.
 */
const HEADERS = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store", "Referrer-Policy": "strict-origin-when-cross-origin" };

export async function GET(request: Request, ctx: RouteContext<"/go/[dealId]">) {
  await connection();
  const { dealId: shortId } = await ctx.params;
  const url = new URL(request.url);
  const toDirections = url.searchParams.get("to") === "directions";
  const surface = url.searchParams.get("s")?.match(/^[a-z0-9._-]{1,40}$/)?.[0] ?? null;

  const deal = await db.deal.findFirst({
    where: { AND: [publicDealWhere(), { shortId }] },
    select: {
      id: true,
      slug: true,
      shortId: true,
      channelId: true,
      redemptionMethod: true,
      externalUrl: true,
      affiliateUrl: true,
      address: { select: { line1: true, city: true, region: true, postalCode: true, countryCode: true, latitude: true, longitude: true } },
      channel: { select: { showAddress: true, address: { select: { line1: true, city: true, region: true, postalCode: true, countryCode: true, latitude: true, longitude: true } } } },
    },
  });
  const back = (path = "/deals") => NextResponse.redirect(new URL(path, siteConfig.url), { status: 302, headers: HEADERS });
  if (!deal) return back();

  let target: string | null = null;
  let type: "OUTBOUND_CLICK" | "AFFILIATE_CLICK" | "DIRECTIONS_CLICK" = "OUTBOUND_CLICK";
  if (toDirections) {
    const ch = deal.channel.address;
    // Private channel addresses: route to the area (city centroid), never the street.
    const a = deal.address ?? (ch && !deal.channel.showAddress ? { ...ch, line1: null, postalCode: null } : ch);
    if (a) {
      const dest =
        a.latitude != null && a.longitude != null && !a.line1 && deal.address
          ? `${a.latitude},${a.longitude}`
          : [a.line1, a.city, a.region, a.postalCode, a.countryCode].filter(Boolean).join(", ");
      target = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
      type = "DIRECTIONS_CLICK";
    }
  } else if (deal.redemptionMethod === "AFFILIATE_LINK" && deal.affiliateUrl) {
    target = deal.affiliateUrl;
    type = "AFFILIATE_CLICK";
  } else if (deal.redemptionMethod === "EXTERNAL_LINK" && deal.externalUrl) {
    target = deal.externalUrl;
  }

  // Defense in depth: re-validate the stored URL before sending anyone there.
  const checked = target ? validateOutboundUrl(target) : null;
  if (!checked || !checked.ok) return back(`/deals/${deal.slug}-${deal.shortId}`);

  const viewer = await getViewer().catch(() => null);
  const rc = requestContext(request.headers, viewer?.id ?? null, clientIp(request));
  if (rc && !(await isOwnDeal(viewer?.id ?? null, deal.channelId))) {
    await recordEvents([{ ...rc, type, dealId: deal.id, channelId: deal.channelId, surface }]).catch((e) => console.error("[go] event", e));
  }
  return NextResponse.redirect(checked.url, { status: 302, headers: HEADERS });
}
