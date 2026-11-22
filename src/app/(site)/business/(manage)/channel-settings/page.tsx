import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelContactForm, ChannelHandleForm, ChannelImagesForm, ChannelLocationForm, ChannelProfileForm } from "@/components/business/channel-settings-forms";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/validation/channel";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { formatPhone } from "@/lib/phone";

export const metadata: Metadata = { title: "Channel settings", robots: { index: false } };

export default function ChannelSettingsPage() {
  return (
    <>
      <PageHeader title="Channel settings" description="How your channel looks to buyers. Changes show on your channel and deals within a minute." />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6" role="status" aria-label="Loading">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
        }
      >
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await connection();
  const { channel } = await requireChannelOwnerPage("/business/channel-settings");
  const tree = await getCategoryTree();
  const categories = tree.map((c) => ({ id: c.id, name: c.name, children: c.children.map((ch) => ({ id: ch.id, name: ch.name })) }));
  const social = Object.fromEntries((Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]).map((p) => [p, channel.socialLinks[p] ?? ""])) as Record<SocialPlatform, string>;
  return (
    <div className="flex flex-col gap-6">
      <Section id="images" title="Images" description="Your cover and profile picture appear on your channel page and next to every deal.">
        <ChannelImagesForm name={channel.name} avatarUrl={channel.avatarUrl} coverUrl={channel.coverUrl} />
      </Section>
      <Section id="profile" title="Profile">
        <ChannelProfileForm defaults={{ name: channel.name, kind: channel.kind, categoryId: channel.categoryId ?? "", description: channel.description ?? "" }} categories={categories} />
      </Section>
      <Section id="contact" title="Contact & links">
        <ChannelContactForm
          defaults={{
            websiteUrl: channel.websiteUrl ?? "",
            publicEmail: channel.publicEmail ?? "",
            phone: channel.phoneE164 ? formatPhone(channel.phoneE164) : "",
            whatsapp: channel.whatsappE164 ? formatPhone(channel.whatsappE164) : "",
            social,
          }}
        />
      </Section>
      <Section id="location" title="Location" description="Used to show your deals to people nearby.">
        <ChannelLocationForm
          kind={channel.kind}
          defaults={{
            line1: channel.address?.line1 ?? "",
            city: channel.address?.city ?? "",
            region: channel.address?.region ?? "",
            postalCode: channel.address?.postalCode ?? "",
            countryCode: (channel.address?.countryCode ?? "US") as "US",
            showAddress: channel.showAddress,
          }}
        />
      </Section>
      <Section id="channel-url" title="Channel URL">
        <ChannelHandleForm handle={channel.handle} nextChangeAt={channel.nextHandleChangeAt?.toISOString() ?? null} locked={channel.handleLocked} />
      </Section>
    </div>
  );
}
