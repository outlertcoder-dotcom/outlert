import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getSitemapDealFileCount } from "@/server/modules/deals/cached";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = siteConfig.url.replace(/\/$/, "");
  const dealFiles = await getSitemapDealFileCount();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/go/", "/dashboard", "/business", "/admin", "/owner", "/search", "/for-you", "/collections"],
      },
    ],
    sitemap: [`${base}/sitemap.xml`, ...Array.from({ length: dealFiles }, (_, i) => `${base}/deals/sitemap/${i}.xml`)],
    host: siteConfig.url,
  };
}
