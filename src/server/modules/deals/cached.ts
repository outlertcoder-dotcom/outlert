import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getPublicDeal, sitemapDealFileCount, sitemapDeals } from "./queries";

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

export async function getSitemapDeals(file: number) {
  "use cache";
  cacheLife("hours");
  cacheTag("deals");
  return sitemapDeals(file);
}

export async function getSitemapDealFileCount() {
  "use cache";
  cacheLife("hours");
  cacheTag("deals");
  return sitemapDealFileCount();
}

/** Channels worth indexing: active, with at least one published deal. */
export async function getSitemapChannels() {
  "use cache";
  cacheLife("hours");
  cacheTag("channels");
  const { sitemapChannels } = await import("@/server/modules/channels/public");
  return sitemapChannels();
}

/** Home hero counts. A few minutes stale is fine; edits and publishes refresh the "deals" tag anyway. */
export async function getLiveCounts() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  cacheTag("deals", "channels");
  const { liveCounts } = await import("./queries");
  return liveCounts();
}
