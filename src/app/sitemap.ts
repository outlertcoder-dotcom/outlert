import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { dealPathSegment } from "@/lib/slug";
import { getAllCategorySlugs } from "@/server/modules/categories/queries";
import { getSitemapChannels, getSitemapDeals } from "@/server/modules/deals/cached";

/**
 * Home, listings, categories, channels with deals and every live deal (expired deals are noindex and left out).
 * One file is fine up to ~45k deals; past that, split with generateSitemaps().
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [slugs, deals, channels] = await Promise.all([getAllCategorySlugs(), getSitemapDeals(), getSitemapChannels()]);
  const base = siteConfig.url.replace(/\/$/, "");
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/deals`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${base}/trending`, changeFrequency: "hourly", priority: 0.7 },
    { url: `${base}/categories`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${base}/channels`, changeFrequency: "daily", priority: 0.6 },
    ...slugs.map((slug) => ({ url: `${base}/categories/${slug}`, changeFrequency: "daily" as const, priority: 0.5 })),
    ...channels.map((c) => ({ url: `${base}/channels/${c.handle}`, lastModified: c.updatedAt, changeFrequency: "daily" as const, priority: 0.5 })),
    ...deals.map((d) => ({ url: `${base}/deals/${dealPathSegment(d.slug, d.shortId)}`, lastModified: d.updatedAt, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
