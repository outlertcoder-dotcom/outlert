import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getPublicDeal, sitemapDeals } from "./queries";

/**
 * Deal page data, shared across visitors. Short life so expiry and edits show
 * quickly; Phase 5 calls revalidateTag(`deal:${shortId}`) on every edit.
 */
export async function getDealForPage(shortId: string) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 3600 });
  cacheTag("deals", `deal:${shortId}`);
  const deal = await getPublicDeal(shortId);
  return deal ? { ...deal, renderedAt: Date.now() } : null;
}

export async function getSitemapDeals() {
  "use cache";
  cacheLife("hours");
  cacheTag("deals");
  return sitemapDeals();
}

/** Channels worth indexing: active, with at least one published deal. */
export async function getSitemapChannels() {
  "use cache";
  cacheLife("hours");
  cacheTag("channels");
  const { sitemapChannels } = await import("@/server/modules/channels/public");
  return sitemapChannels();
}
