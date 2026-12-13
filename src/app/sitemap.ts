import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getAllCategorySlugs } from "@/server/modules/categories/queries";
import { getSitemapChannels } from "@/server/modules/deals/cached";

/**
 * Home, listings, categories and shops with deals. Live deals have their own numbered files
 * (/deals/sitemap/<n>.xml, 40,000 each), all listed in robots.txt.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [slugs, channels] = await Promise.all([getAllCategorySlugs(), getSitemapChannels()]);
  const base = siteConfig.url.replace(/\/$/, "");
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/deals`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${base}/trending`, changeFrequency: "hourly", priority: 0.7 },
    { url: `${base}/categories`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${base}/channels`, changeFrequency: "daily", priority: 0.6 },
    ...slugs.map((slug) => ({ url: `${base}/categories/${slug}`, changeFrequency: "daily" as const, priority: 0.5 })),
    ...channels.map((c) => ({ url: `${base}/channels/${c.handle}`, lastModified: c.updatedAt, changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
