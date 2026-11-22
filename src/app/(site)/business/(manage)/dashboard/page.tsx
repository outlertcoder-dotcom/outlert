import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Eye,
  Info,
  MousePointerClick,
  Plus,
  ShieldAlert,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SetupChecklist } from "@/components/business/setup-checklist";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { dealPathSegment } from "@/lib/slug";
import { formatRelative } from "@/lib/time";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { channelOverview, setupChecklist } from "@/server/modules/channels/manage";

export const metadata: Metadata = { title: "Business overview", robots: { index: false } };

export default function BusinessDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const { channel } = await requireChannelOwnerPage("/business/dashboard");
  const [stats, checklist] = [await channelOverview(channel.id), setupChecklist(channel)];
  const s = stats.dealsByStatus;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description={
          <span className="inline-flex items-center gap-1.5">
            {channel.name} · @{channel.handle}
            {channel.verificationStatus === "VERIFIED" ? (
              <BadgeCheck className="size-4 text-verified" aria-label="Verified" />
            ) : null}
          </span>
        }
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href={`/channels/${channel.handle}`}>View channel</Link>
            </Button>
            <Button asChild>
              <Link href="/business/deals/new">
                <Plus aria-hidden /> New deal
              </Link>
            </Button>
          </div>
        }
      />

      {channel.status !== "ACTIVE" ? (
        <div role="alert" className="flex gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div>
            <p className="font-semibold">
              Your channel is {channel.status === "SUSPENDED" ? "suspended" : "deactivated"}
            </p>
            <p className="text-sm text-muted-foreground">
              It&apos;s hidden from buyers and you can&apos;t make changes.{" "}
              <Link href="/dashboard/standing" className="font-medium text-primary hover:underline">
                See why and appeal
              </Link>
            </p>
          </div>
        </div>
      ) : null}

      {checklist.done < checklist.total ? (
        <Section
          id="setup"
          title="Finish setting up your channel"
          description="Complete channels get more followers and more clicks."
        >
          <SetupChecklist {...checklist} />
        </Section>
      ) : null}

      <section aria-labelledby="perf" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 id="perf" className="font-semibold">
            Last 7 days
          </h2>
          <span className="text-xs text-muted-foreground">compared with the 7 days before</span>
        </div>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            icon={Users}
            label="Followers"
            value={stats.followers.total}
            delta={stats.followers.new7d}
            deltaLabel="new"
            absolute
          />
          <Stat
            icon={Eye}
            label="Impressions"
            hint="Times your deals appeared in feeds and search"
            value={stats.current.impressions}
            prev={stats.previous.impressions}
          />
          <Stat
            icon={Eye}
            label="Deal views"
            hint="Times someone opened a deal page"
            value={stats.current.views}
            prev={stats.previous.views}
          />
          <Stat
            icon={MousePointerClick}
            label="Clicks"
            hint="Link, contact, directions and coupon clicks"
            value={stats.current.clicks}
            prev={stats.previous.clicks}
          />
        </ul>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Clicks are people heading to your site, calling or getting directions. They aren&apos;t purchases: {
            "Outlert"
          }{" "}
          can&apos;t see what happens after someone leaves.
        </p>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section id="top" title="Top deals" description="By views, all time">
          {stats.topDeals.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No published deals yet.{" "}
              <Link href="/business/deals/new" className="font-medium text-primary hover:underline">
                Create your first deal
              </Link>
            </p>
          ) : (
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">
                      Deal
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Views
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Clicks
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Saves
                    </th>
                    <th scope="col" className="px-5 py-2 text-right font-medium sm:px-6">
                      <abbr title="Click-through rate: clicks ÷ views">CTR</abbr>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stats.topDeals.map((d) => (
                    <tr key={d.id} className="border-b last:border-0">
                      <td className="max-w-0 px-5 py-2.5 sm:px-6">
                        <Link
                          href={`/deals/${dealPathSegment(d.slug, d.shortId)}`}
                          className="block truncate font-medium hover:underline"
                        >
                          {d.title}
                        </Link>
                        {d.status === "EXPIRED" || (d.expiresAt && d.expiresAt < new Date()) ? (
                          <span className="text-xs text-muted-foreground">Ended</span>
                        ) : null}
                      </td>
                      <td className="px-2 text-right tabular-nums">{d.viewCount.toLocaleString("en-US")}</td>
                      <td className="px-2 text-right tabular-nums">{d.clickCount.toLocaleString("en-US")}</td>
                      <td className="px-2 text-right tabular-nums">{d.saveCount.toLocaleString("en-US")}</td>
                      <td className="px-5 text-right tabular-nums sm:px-6">
                        {d.viewCount ? `${((d.clickCount / d.viewCount) * 100).toFixed(1)}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Link href="/business/analytics" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
            See trends, sources and devices in Analytics
          </Link>
        </Section>

        <div className="flex flex-col gap-6">
          <Section id="deals" title="Your deals">
            <ul className="grid grid-cols-2 gap-3 text-sm">
              {(
                [
                  ["Live", s.PUBLISHED ?? 0, "live"],
                  ["In review", s.PENDING_REVIEW ?? 0, "review"],
                  ["Drafts", s.DRAFT ?? 0, "drafts"],
                  ["Expired", s.EXPIRED ?? 0, "expired"],
                ] as const
              ).map(([label, n, tab]) => (
                <li key={label}>
                  <Link
                    href={`/business/deals?tab=${tab}`}
                    className="block rounded-lg bg-muted/50 p-3 transition-colors hover:bg-muted"
                  >
                    <span className="block text-xs text-muted-foreground">{label}</span>
                    <span className="block text-xl font-semibold tabular-nums">{n}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
          <Section id="recent-followers" title="New followers">
            {stats.recentFollowers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No followers yet. Share your channel link to get your first ones.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {stats.recentFollowers.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 text-sm">
                    <ChannelAvatar name={f.user.name || "?"} url={null} size="sm" />
                    <span className="flex-1 truncate font-medium">{f.user.name || "Outlert member"}</span>
                    <span className="text-xs text-muted-foreground">{formatRelative(f.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            {stats.followers.total > 0 ? (
              <Link
                href="/business/followers"
                className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
              >
                All followers
              </Link>
            ) : null}
          </Section>
        </div>
      </div>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  hint,
  value,
  prev,
  delta,
  deltaLabel,
  absolute,
}: {
  icon: typeof Eye;
  label: string;
  hint?: string;
  value: number;
  prev?: number;
  delta?: number;
  deltaLabel?: string;
  absolute?: boolean;
}) {
  const d = absolute ? (delta ?? 0) : prev !== undefined ? value - prev : 0;
  const pct = !absolute && prev ? Math.round((d / prev) * 100) : null;
  const up = d > 0;
  return (
    <li className="rounded-xl border bg-card p-4 shadow-xs">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground" title={hint}>
        <Icon className="size-3.5" aria-hidden /> {label}
      </p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums">{value.toLocaleString("en-US")}</p>
      <p
        className={cn(
          "mt-0.5 flex items-center gap-0.5 text-xs tabular-nums",
          d === 0 ? "text-muted-foreground" : up ? "text-success" : "text-destructive",
        )}
      >
        {d !== 0 ? (
          up ? (
            <ArrowUpRight className="size-3.5" aria-hidden />
          ) : (
            <ArrowDownRight className="size-3.5" aria-hidden />
          )
        ) : null}
        {absolute
          ? `${d > 0 ? "+" : ""}${d} ${deltaLabel}`
          : d === 0
            ? "No change"
            : `${d > 0 ? "+" : ""}${d.toLocaleString("en-US")}${pct !== null ? ` (${pct > 0 ? "+" : ""}${pct}%)` : ""}`}
      </p>
      {hint ? <p className="sr-only">{hint}</p> : null}
    </li>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading">
      <Skeleton className="h-10 w-48" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}
