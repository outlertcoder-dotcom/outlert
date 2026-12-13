import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { dealPathSegment } from "@/lib/slug";
import { getSitemapDealFileCount, getSitemapDeals } from "@/server/modules/deals/cached";

/** Live deals, 40,000 per file: /deals/sitemap/0.xml, /deals/sitemap/1.xml… (listed in robots.txt). */
export async function generateSitemaps() {
  const files = await getSitemapDealFileCount();
  return Array.from({ length: files }, (_, id) => ({ id }));
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const file = Math.max(0, Number(await id) || 0);
  const base = siteConfig.url.replace(/\/$/, "");
  const deals = await getSitemapDeals(file);
  return deals.map((d) => ({ url: `${base}/deals/${dealPathSegment(d.slug, d.shortId)}`, lastModified: d.updatedAt, changeFrequency: "daily" as const, priority: 0.6 }));
}
