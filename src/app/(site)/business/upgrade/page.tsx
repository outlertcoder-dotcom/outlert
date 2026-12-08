import { BarChart3, BadgeCheck, CheckCircle2, Megaphone, Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CreateChannelForm } from "@/components/channels/create-channel-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/time";
import { requireUserPage } from "@/server/auth/page-guards";
import { getDisplayPrefs } from "@/server/modules/account/service";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { getOwnChannelSummary } from "@/server/modules/channels/service";
import { formatPlace } from "@/lib/geo";

export const metadata: Metadata = { title: "Sell on Outlert", robots: { index: false } };

const BENEFITS = [
  { icon: Megaphone, t: "Free, forever", d: "Post deals at no cost. No listing fees, no commission." },
  { icon: Users, t: "Build followers", d: "People follow your channel and hear about new deals first." },
  { icon: BarChart3, t: "See what works", d: "Views, saves and clicks to your shop, per deal." },
  { icon: BadgeCheck, t: "Get verified", d: "Registered businesses can earn a verified badge." },
];

export default function UpgradePage({ searchParams }: PageProps<"/business/upgrade">) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-[720px] rounded-xl" />}>
        <UpgradeContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function UpgradeContent({ searchParams }: { searchParams: PageProps<"/business/upgrade">["searchParams"] }) {
  const { actor } = await requireUserPage("/business/upgrade");
  const [channel, prefs, params] = await Promise.all([
    getOwnChannelSummary(actor.id),
    getDisplayPrefs(actor.id),
    searchParams,
  ]);

  if (channel) {
    const where = channel.address ? formatPlace(channel.address) : "";
    return (
      <div className="flex flex-col gap-6">
        {params.created === "1" && (
          <Callout tone="success" title={`@${channel.handle} is ready`}>
            Your channel is live and your account is now a seller account. Add a profile picture, then post your
            first deal.
          </Callout>
        )}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-title">Your channel</h1>
            <p className="mt-1 text-muted-foreground">One channel per account for now.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/channels/${channel.handle}`}>View channel</Link>
            </Button>
            <Button asChild>
              <Link href="/business/deals/new">
                <Plus aria-hidden /> Post a deal
              </Link>
            </Button>
          </div>
        </header>
        <div className="rounded-2xl border bg-card p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground">
              {channel.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="text-xl font-semibold">{channel.name}</p>
              <p className="text-muted-foreground">@{channel.handle}</p>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="Type" value={channel.kind === "BUSINESS" ? "Business" : "Individual seller"} />
            <Detail label="Category" value={channel.category?.name ?? "—"} />
            <Detail label="Location" value={where || "—"} />
            <Detail
              label="Status"
              value={
                <Badge variant={channel.status === "ACTIVE" ? "success" : "destructive"}>
                  {channel.status === "ACTIVE" ? "Active" : channel.status.toLowerCase()}
                </Badge>
              }
            />
            <Detail
              label="Verification"
              value={
                <Badge variant={channel.verificationStatus === "VERIFIED" ? "verified" : "muted"}>
                  {channel.verificationStatus === "VERIFIED" ? "Verified business" : "Not verified"}
                </Badge>
              }
            />
            <Detail
              label="Created"
              value={formatDateTime(channel.createdAt, { style: "date", timeZone: prefs.timeZone ?? undefined })}
            />
          </dl>
          <p className="mt-6 text-sm text-muted-foreground">
            New channels start with review on their first few deals. That&apos;s how we keep listings trustworthy. After
            a few approved deals, yours publish instantly.
          </p>
        </div>
      </div>
    );
  }

  const tree = await getCategoryTree();
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section>
        <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-display">
          Share your deals with people who want them
        </h1>
        <p className="mt-3 text-muted-foreground">
          Turn your account into a channel in a minute. You keep the same sign-in, saves and follows. Buyers contact you
          or visit your shop directly. We never take a cut.
        </p>
        <ul className="mt-8 grid gap-5">
          {BENEFITS.map((b) => (
            <li key={b.t} className="flex gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
                <b.icon className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block font-medium">{b.t}</span>
                <span className="block text-sm text-muted-foreground">{b.d}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-success" aria-hidden /> No credit card. No business registration needed.
        </p>
      </section>
      <section aria-labelledby="create-heading" className="rounded-2xl border bg-card p-6 sm:p-8">
        <h2 id="create-heading" className="mb-6 text-xl font-semibold">
          Create your channel
        </h2>
        <CreateChannelForm categories={tree} defaultCountry={prefs.countryCode} />
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
