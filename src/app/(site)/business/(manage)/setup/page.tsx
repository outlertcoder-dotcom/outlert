import { PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelContactForm, ChannelImagesForm, ChannelProfileForm } from "@/components/business/channel-settings-forms";
import { SetupChecklist } from "@/components/business/setup-checklist";
import { Section } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/validation/channel";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { setupChecklist } from "@/server/modules/channels/manage";

export const metadata: Metadata = { title: "Set up your channel", robots: { index: false } };

/** First-run setup after creating a channel. Everything here is also in Channel settings. */
export default function SetupPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Setup />
    </Suspense>
  );
}

async function Setup() {
  await connection();
  const { channel } = await requireChannelOwnerPage("/business/setup");
  const tree = await getCategoryTree();
  const checklist = setupChecklist(channel);
  const categories = tree.map((c) => ({ id: c.id, name: c.name, children: c.children.map((ch) => ({ id: ch.id, name: ch.name })) }));
  const social = Object.fromEntries((Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]).map((p) => [p, channel.socialLinks[p] ?? ""])) as Record<SocialPlatform, string>;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 rounded-xl border bg-gradient-to-br from-[var(--gradient-from)] to-[var(--gradient-to)] p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
          <PartyPopper className="size-6" aria-hidden />
        </span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold tracking-tight">Welcome, @{channel.handle}</h1>
          <p className="mt-1 text-muted-foreground">A few minutes here makes your channel look trustworthy. You can skip and come back any time.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/business/dashboard">{checklist.done === checklist.total ? "Go to dashboard" : "Skip for now"}</Link>
        </Button>
      </header>
      <Section id="progress" title="Your progress">
        <SetupChecklist {...checklist} />
      </Section>
      <Section id="images" title="1. Add your images" description="Channels with a picture and cover get noticeably more follows.">
        <ChannelImagesForm name={channel.name} avatarUrl={channel.avatarUrl} coverUrl={channel.coverUrl} />
      </Section>
      <Section id="profile" title="2. Tell buyers about you">
        <ChannelProfileForm defaults={{ name: channel.name, kind: channel.kind, categoryId: channel.categoryId ?? "", description: channel.description ?? "" }} categories={categories} />
      </Section>
      <Section id="contact" title="3. How can buyers reach you?">
        <ChannelContactForm defaults={{ websiteUrl: channel.websiteUrl ?? "", publicEmail: channel.publicEmail ?? "", phone: channel.phoneE164 ?? "", whatsapp: channel.whatsappE164 ?? "", social }} />
      </Section>
      <div className="flex justify-end">
        <Button asChild>
          <Link href="/business/dashboard">Done — go to my dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
