import { Download, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BarList } from "@/components/analytics/bar-list";
import { RangePicker } from "@/components/analytics/range-picker";
import { StatCard } from "@/components/analytics/stat-card";
import { TrendChart } from "@/components/analytics/trend-chart";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { parseRange, rangeLabel, rate, toDay } from "@/lib/analytics/range";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { channelReport } from "@/server/modules/analytics/reports";

export const metadata: Metadata = { title: "Analytics", robots: { index: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function BusinessAnalyticsPage({ searchParams }: PageProps<"/business/analytics">) {
  return (
    <Suspense fallback={<AnalyticsSkeleton />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/business/analytics">["searchParams"] }) {
  await connection();
  const { channel } = await requireChannelOwnerPage("/business/analytics");
  const sp = await searchParams;
  const now = new Date();
  const range = parseRange({ range: one(sp.range), from: one(sp.from), to: one(sp.to) }, now);
  const r = await channelReport(channel.id, range);
  const t = r.totals;
  const p = r.previous;
  const exportHref = `/business/analytics/export?range=${range.preset}${range.preset === "custom" ? `&from=${range.from}&to=${range.to}` : ""}`;

  const points = r.series.map((s) => ({
    date: s.date,
    values: { views: s.current.views, impressions: s.current.impressions, clicks: s.current.clicks, saves: s.current.saves, followers: s.current.followerTotal, profileViews: s.current.profileViews },
    previous: s.previous ? { views: s.previous.views, impressions: s.previous.impressions, clicks: s.previous.clicks, saves: s.previous.saves, followers: null, profileViews: s.previous.profileViews } : null,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analytics"
        description={`${rangeLabel(range)} · compared with the ${range.days} days before`}
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={exportHref} download>
              <Download aria-hidden /> Export CSV
            </a>
          </Button>
        }
      />
      <RangePicker range={range} today={toDay(now)} />

      <section aria-labelledby="summary-h" className="flex flex-col gap-3">
        <h2 id="summary-h" className="sr-only">
          Summary
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          <StatCard label="Impressions" value={t.impressions} previous={p.impressions} hint="Times your deals appeared in feeds, search and pages." />
          <StatCard label="Deal views" value={t.views} previous={p.views} hint="Times someone opened one of your deals." />
          <StatCard label="Unique viewers" value={t.uniqueViewers} previous={p.uniqueViewers} hint="People who opened a deal, counted once per day." />
          <StatCard label="View rate" value={rate(t.views, t.impressions)} previous={rate(p.views, p.impressions)} format="percent" hint="Views ÷ impressions." />
          <StatCard label="Clicks" value={t.clicks} previous={p.clicks} hint="To your site, affiliate links, contact, directions or coupon. Not purchases." />
          <StatCard label="Click-through rate" value={rate(t.clicks, t.views)} previous={rate(p.clicks, p.views)} format="percent" hint="Clicks ÷ deal views." />
          <StatCard label="Saves" value={t.saves} previous={p.saves} />
          <StatCard label="New followers" value={t.followersGained} previous={p.followersGained} hint={`${r.followersNow.toLocaleString("en-US")} followers now${t.followersLost ? ` · ${t.followersLost} unfollowed` : ""}`} />
        </ul>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Clicks show people heading to buy or get in touch. Outlert can&apos;t see what happens after that, so they aren&apos;t sales. Numbers update every hour; days are in UTC. Bots and your own visits aren&apos;t counted.
        </p>
      </section>

      <Section id="trend" title="Over time">
        <TrendChart
          points={points}
          metrics={[
            { key: "views", label: "Views", description: "deal page opens per day" },
            { key: "impressions", label: "Impressions", description: "times your deals were shown" },
            { key: "clicks", label: "Clicks", description: "site, contact, directions and coupon clicks" },
            { key: "saves", label: "Saves", description: "deals bookmarked" },
            { key: "followers", label: "Followers", description: "total at the end of each day" },
            { key: "profileViews", label: "Channel visits", description: "views of your channel page" },
          ]}
        />
      </Section>

      <Section id="top-deals" title="Top deals" description="By views in this period">
        {r.topDeals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No deal activity in this period.{" "}
            <Link href="/business/deals/new" className="font-medium text-primary hover:underline">
              Post a deal
            </Link>
          </p>
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="w-[45%] px-5 py-2 font-medium sm:px-6">Deal</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Impressions</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Views</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Clicks</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    <abbr title="Click-through rate: clicks ÷ views">CTR</abbr>
                  </th>
                  <th scope="col" className="px-5 py-2 text-right font-medium sm:px-6">Saves</th>
                </tr>
              </thead>
              <tbody>
                {r.topDeals.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="max-w-0 px-5 py-2.5 sm:px-6">
                      <Link href={d.href} className="block truncate font-medium hover:underline">
                        {d.title}
                      </Link>
                    </td>
                    <td className="px-2 text-right tabular-nums">{d.impressions.toLocaleString("en-US")}</td>
                    <td className="px-2 text-right tabular-nums">{d.views.toLocaleString("en-US")}</td>
                    <td className="px-2 text-right tabular-nums">{d.clicks.toLocaleString("en-US")}</td>
                    <td className="px-2 text-right tabular-nums">{d.views ? `${((d.clicks / d.views) * 100).toFixed(1)}%` : "—"}</td>
                    <td className="px-5 text-right tabular-nums sm:px-6">{d.saves.toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section id="surfaces" title="Where buyers saw your deals" description="Impressions by place on Outlert">
          <BarList label="Impressions by place" items={r.breakdowns.surfaces} empty="No impressions yet." />
        </Section>
        <Section id="referrers" title="Where views came from" description="Deal views by source">
          <BarList label="Views by source" items={r.breakdowns.referrers} empty="No views yet." />
        </Section>
        <Section id="devices" title="Devices" description="Deal views by device">
          <BarList label="Views by device" items={r.breakdowns.devices.map((d) => ({ label: d.key ? d.key[0]!.toUpperCase() + d.key.slice(1) : "Unknown", n: d.n }))} empty="No views yet." />
        </Section>
      </div>
      {r.breakdownsPartial ? <p className="text-xs text-muted-foreground">Breakdowns cover {r.breakdownsFrom} onwards (detailed events are kept for 90 days). Totals and charts cover the full period.</p> : null}
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading analytics">
      <Skeleton className="h-10 w-48" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
