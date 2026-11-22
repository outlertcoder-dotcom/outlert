import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RemoveDealButton, RestoreDealButton } from "@/components/admin/enforcement";
import { cap, ListFilters, qs } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { DealStatusBadge } from "@/components/business/deals/status-badge";
import { Pagination } from "@/components/deals/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import type { DealStatus } from "@/generated/prisma/enums";
import { canModerator } from "@/lib/deals/lifecycle";
import { formatMoney } from "@/lib/money";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { listAdminDeals } from "@/server/modules/admin/directory";

export const metadata: Metadata = { title: "Deals · Admin", robots: { index: false, follow: false } };
const STATUSES: DealStatus[] = ["PUBLISHED", "PENDING_REVIEW", "PAUSED", "EXPIRED", "REJECTED", "REMOVED", "DRAFT", "ARCHIVED"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function AdminDealsPage({ searchParams }: PageProps<"/admin/deals">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Deals" description="Every deal on Outlert. Search by title, short id or @channel." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/deals">["searchParams"] }) {
  await connection();
  await requirePermissionPage("DEALS_REMOVE", "/admin/deals");
  const sp = await searchParams;
  const q = one(sp.q);
  const s = one(sp.status);
  const status = STATUSES.includes(s as DealStatus) ? (s as DealStatus) : undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const r = await listAdminDeals({ q, status, page });
  return (
    <>
      <ListFilters action="/admin/deals" q={q} placeholder="Title, short id or @channel" selects={[{ name: "status", label: "Status", value: status, options: STATUSES.map((v) => ({ value: v, label: cap(v) })) }]} />
      <p className="text-sm text-muted-foreground">{r.total.toLocaleString("en-US")} deals</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="w-[40%] px-4 py-2.5 font-medium">Deal</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Channel</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
              <th scope="col" className="px-2 py-2.5 text-right font-medium">Price</th>
              <th scope="col" className="px-2 py-2.5 text-right font-medium">Risk</th>
              <th scope="col" className="px-2 py-2.5 text-right font-medium">Reports</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((d) => (
              <tr key={d.id} className="border-b last:border-0">
                <td className="max-w-0 px-4 py-2.5">
                  <Link href={d.href} className="block truncate font-medium hover:underline">{d.title}</Link>
                  <span className="text-xs text-muted-foreground">{d.shortId} · {d.viewCount.toLocaleString("en-US")} views</span>
                </td>
                <td className="px-2"><Link href={`/admin/channels/${d.channel.id}`} className="hover:underline">@{d.channel.handle}</Link></td>
                <td className="px-2"><DealStatusBadge status={d.status} /></td>
                <td className="px-2 text-right tabular-nums">{d.dealPrice ? formatMoney(d.dealPrice.toString(), d.currency) : "—"}</td>
                <td className={`px-2 text-right tabular-nums ${d.riskScore >= 50 ? "font-semibold text-destructive" : ""}`}>{d.riskScore}</td>
                <td className={`px-2 text-right tabular-nums ${d._count.reports ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{d._count.reports}</td>
                <td className="px-4 py-2 text-right">
                  {canModerator("remove", d.status) ? <RemoveDealButton dealId={d.id} title={d.title} /> : canModerator("reinstate", d.status) ? <RestoreDealButton dealId={d.id} /> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={r.page} pageCount={r.pageCount} hrefFor={(p) => `/admin/deals${qs({ q, status, page: p })}`} />
    </>
  );
}
