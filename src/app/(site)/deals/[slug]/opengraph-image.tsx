import { offerParts } from "@/components/deals/offer";
import { parseDealPathSegment } from "@/lib/slug";
import { connection } from "next/server";
import { db } from "@/server/db/client";
import { getDealForPage } from "@/server/modules/deals/cached";
import { imageDataUri, OG_SIZE, shareCard } from "@/server/og/card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Deal on Outlert";

export async function generateStaticParams() {
  return [{ slug: "__none__" }];
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const shortId = parseDealPathSegment((await params).slug);
  const deal = shortId ? await getDealForPage(shortId) : null;
  if (!deal)
    return shareCard({
      eyebrow: "Outlert",
      title: "Deals from local shops and online stores",
      meta: "www.outlert.com",
    });
  const img = await db.dealImage.findFirst({
    where: { dealId: deal.id },
    orderBy: { sortOrder: "asc" },
    select: { asset: { select: { variants: true } } },
  });
  const key = (img?.asset.variants as Record<string, string> | null)?.card ?? null;
  const o = offerParts(deal);
  const where = deal.isOnline
    ? ""
    : deal.location
      ? `${deal.location.city}${deal.location.region ? `, ${deal.location.region}` : ""}`
      : "";
  return shareCard({
    eyebrow: `${deal.channel.name}${deal.channel.verified ? " · Verified" : ""}`,
    title: deal.title,
    price: o.price ?? o.label ?? null,
    was: o.was,
    badge: o.pct,
    meta: [where, deal.category.name].filter(Boolean).join(" · "),
    photo: await imageDataUri(key, 540, 630),
  });
}
