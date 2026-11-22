import { connection } from "next/server";
import { db } from "@/server/db/client";
import { imageDataUri, OG_SIZE, shareCard } from "@/server/og/card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Channel on Outlert";

export async function generateStaticParams() {
  return [{ handle: "__none__" }];
}

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  await connection();
  const handle = (await params).handle.toLowerCase();
  const c = await db.channel.findFirst({ where: { handle, status: "ACTIVE", deletedAt: null }, select: { name: true, handle: true, avatarKey: true, verificationStatus: true, activeDealCount: true, followerCount: true, description: true, address: { select: { city: true, region: true } } } });
  if (!c) return shareCard({ eyebrow: "Outlert", title: "Deals from local shops and online stores", meta: "www.outlert.com" });
  return shareCard({
    eyebrow: `@${c.handle}${c.verificationStatus === "VERIFIED" ? " · Verified business" : ""}`,
    title: c.name,
    meta: [c.address ? `${c.address.city}${c.address.region ? `, ${c.address.region}` : ""}` : "Online", `${c.activeDealCount} live deals`, `${c.followerCount.toLocaleString("en-US")} followers`].join(" · "),
    photo: await imageDataUri(c.avatarKey, 360, 360),
    round: true,
  });
}
