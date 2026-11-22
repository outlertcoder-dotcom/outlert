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
import { requirePermissionPage } from "@/server/auth/page-guards";
import { hasPermission } from "@/server/auth/permissions";
import { platformReport } from "@/server/modules/analytics/reports";

export const metadata: Metadata = { title: "Platform analytics", robots: { index: false, follow: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const COUNTRY = new Intl.DisplayNames(["en"], { type: "region" });

export default function PlatformAnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<Skeleton className="h-[70vh] rounded-xl" />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/admin/analytics">["searchParams"] }) {
  await connection();
  const { actor } = await requirePermissionPage("ANALYTICS_VIEW", "/admin/analytics");
  const sp = await searchParams;
  const now = new Date();
  const range = parseRange({ range: one(sp.range), from: one(sp.from), to: one(sp.to) }, now);
  const r = await platformReport(range);
  const t = r.totals;
  const p = r.previous;
  const q = `range=${range.preset}${range.preset === "custom" ? `&from=${range.from}&to=${range.to}` : ""}`;
  const points = r.series.map((s) => ({ date: s.date, values: { ...s.current, clicks: s.current.outboundClicks + s.current.affiliateClicks + s.current.contactClicks }, previous: { ...s.previous, clicks: s.previous.outboundClicks + s.previous.affiliateClicks + s.previous.contactClicks } }));

  return (
    <>
      <PageHeader
        title="Platform analytics"
        description={`${rangeLabel(range)} · compared with the ${range.days} days before`}
        actions={
          hasPermission(actor, "ANALYTICS_EXPORT") ? (
            <Button asChild variant="outline" size="sm">
              <a href={`/admin/analytics/export?${q}`} download>
                <Download aria-hidden /> Export CSV
              </a>
            </Button>
          ) : undefined
        }
      />
      <RangePicker range={range} today={toDay(now)} />

      <section aria-labelledby="now-h" className="flex flex-col gap-3">
        <h2 id="now-h" className="text-sm font-semibold text-muted-foreground">
          Right now
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <StatCard label="Members" value={r.snapshot.users} />
          <StatCard label="Active channels" value={r.snapshot.channels} />
          <StatCard label="Live deals" value={r.snapshot.activeDeals} />
          <StatCard label="Waiting for review" value={r.snapshot.pendingDeals} />
          <StatCard label="Expired deals" value={r.snapshot.expiredDeals} />
        </ul>
      </section>

      <section aria-labelledby="period-h" className="flex flex-col gap-3">
        <h2 id="period-h" className="text-sm font-semibold text-muted-foreground">
          This period
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="New members" value={t.newUsers} previous={p.newUsers} />
          <StatCard label="Active members / day" value={t.avgActiveUsers} previous={p.avgActiveUsers} hint="Signed-in members active on an average day." />
          <StatCard label="Visitors / day" value={t.avgVisitors} previous={p.avgVisitors} hint="Unique visitors on an average day (bots excluded)." />
          <StatCard label="New channels" value={t.newChannels} previous={p.newChannels} />
          <StatCard label="Deals published" value={t.dealsPublished} previous={p.dealsPublished} />
          <StatCard label="Deal views" value={t.views} previous={p.views} />
          <StatCard label="Clicks" value={t.clicks} previous={p.clicks} hint="Website, affiliate, contact and directions." />
          <StatCard label="Click-through rate" value={rate(t.clicks, t.views)} previous={rate(p.clicks, p.views)} format="percent" />
        </ul>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Updated hourly from bot-filtered, deduplicated events. Days are in UTC. Clicks aren&apos;t purchases.
        </p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section id="growth" title="Growth">
          <TrendChart
            points={points}
            metrics={[
              { key: "newUsers", label: "New members", description: "sign-ups per day" },
              { key: "activeUsers", label: "Active members", description: "signed-in members active per day" },
              { key: "newChannels", label: "New channels", description: "channels created per day" },
              { key: "dealsPublished", label: "Deals published", description: "first-time publishes per day" },
            ]}
          />
        </Section>
        <Section id="engagement" title="Engagement">
          <TrendChart
            points={points}
            metrics={[
              { key: "views", label: "Views", description: "deal page opens per day" },
              { key: "impressions", label: "Impressions", description: "deal cards shown per day" },
              { key: "clicks", label: "Clicks", description: "outbound, affiliate and contact clicks" },
              { key: "uniqueVisitors", label: "Visitors", description: "unique visitors per day" },
              { key: "saves", label: "Saves", description: "deals saved per day" },
            ]}
          />
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="categories" title="Popular categories" description="Deal views by top-level category">
          <BarList label="Views by category" items={r.categories.map((c) => ({ label: c.name, n: c.views, href: `/categories/${c.slug}` }))} />
        </Section>
        <Section id="channels" title="Popular channels" description="Deal views by channel">
          <BarList label="Views by channel" items={r.topChannels.map((c) => ({ label: `${c.name} (@${c.handle})`, n: c.views, href: `/channels/${c.handle}` }))} />
        </Section>
      </div>

      <Section id="top-deals" title="Top deals" description="By views in this period">
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="w-[45%] px-5 py-2 font-medium sm:px-6">Deal</th>
                <th scope="col" className="px-2 py-2 font-medium">Channel</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Views</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Clicks</th>
                <th scope="col" className="px-5 py-2 text-right font-medium sm:px-6">Saves</th>
              </tr>
            </thead>
            <tbody>
              {r.topDeals.map((d) => (
                <tr key={d.href} className="border-b last:border-0">
                  <td className="max-w-0 px-5 py-2.5 sm:px-6">
                    <Link href={d.href} className="block truncate font-medium hover:underline">
                      {d.title}
                    </Link>
                  </td>
                  <td className="px-2 text-muted-foreground">@{d.handle}</td>
                  <td className="px-2 text-right tabular-nums">{d.views.toLocaleString("en-US")}</td>
                  <td className="px-2 text-right tabular-nums">{d.clicks.toLocaleString("en-US")}</td>
                  <td className="px-5 text-right tabular-nums sm:px-6">{d.saves.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section id="countries" title="Countries" description="Deal views">
          <BarList label="Views by country" items={r.geo.countries.slice(0, 8).map((c) => ({ label: c.label === "Unknown" ? "Unknown" : (COUNTRY.of(c.label) ?? c.label), n: c.n }))} />
        </Section>
        <Section id="regions" title="US states" description="Deal views">
          <BarList label="Views by US state" items={r.geo.regions.slice(0, 8)} />
        </Section>
        <Section id="devices" title="Devices" description="Deal views">
          <BarList label="Views by device" items={r.devices.map((d) => ({ label: d.label[0]!.toUpperCase() + d.label.slice(1), n: d.n }))} />
        </Section>
      </div>
      <p className="text-xs text-muted-foreground">Location comes from the visitor&apos;s connection (country and state only, never stored as an IP address).{r.breakdownsPartial ? ` Breakdowns cover ${r.breakdownsFrom} onwards.` : ""}</p>
    </>
  );
}
