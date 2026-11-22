import { BadgeCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountStatusBadge } from "@/components/admin/account-status";
import { cap, ListFilters, qs } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { Pagination } from "@/components/deals/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChannelStatus, TrustLevel } from "@/generated/prisma/enums";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { listChannels } from "@/server/modules/admin/directory";

export const metadata: Metadata = { title: "Channels · Admin", robots: { index: false, follow: false } };
const STATUSES: ChannelStatus[] = ["ACTIVE", "SUSPENDED", "DEACTIVATED"];
const TRUST: TrustLevel[] = ["NEW", "STANDARD", "TRUSTED", "RESTRICTED"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function ChannelsAdminPage({ searchParams }: PageProps<"/admin/channels">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Channels" description="Trust levels decide which deals are reviewed before they go live." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/channels">["searchParams"] }) {
  await connection();
  await requirePermissionPage("CHANNELS_REVIEW", "/admin/channels");
  const sp = await searchParams;
  const q = one(sp.q);
  const status = STATUSES.find((s) => s === one(sp.status));
  const trust = TRUST.find((s) => s === one(sp.trust));
  const v = one(sp.verified);
  const verified = v === "yes" ? true : v === "no" ? false : undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const r = await listChannels({ q, status, trust, verified, page });
  return (
    <>
      <ListFilters
        action="/admin/channels"
        q={q}
        placeholder="@handle, name or owner email"
        selects={[
          { name: "status", label: "Status", value: status, options: STATUSES.map((s) => ({ value: s, label: cap(s) })) },
          { name: "trust", label: "Trust level", value: trust, options: TRUST.map((s) => ({ value: s, label: cap(s) })) },
          { name: "verified", label: "Verified", value: v, options: [{ value: "yes", label: "Verified" }, { value: "no", label: "Not verified" }] },
        ]}
      />
      <p className="text-sm text-muted-foreground">{r.total.toLocaleString("en-US")} channels</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">Channel</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Owner</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Trust</th>
              <th scope="col" className="px-2 py-2.5 text-right font-medium">Followers</th>
              <th scope="col" className="px-2 py-2.5 text-right font-medium">Live deals</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Open reports</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((c) => (
              <tr key={c.id} className="border-b last:border-0">
                <td className="px-4 py-2.5">
                  <Link href={`/admin/channels/${c.id}`} className="inline-flex items-center gap-1 font-medium hover:underline">
                    {c.name} {c.verificationStatus === "VERIFIED" ? <BadgeCheck className="size-4 text-verified" aria-label="Verified" /> : null}
                  </Link>
                  <span className="block text-xs text-muted-foreground">@{c.handle} · {c.kind === "BUSINESS" ? "Business" : "Individual"}</span>
                </td>
                <td className="px-2"><Link href={`/admin/users/${c.owner.id}`} className="hover:underline">{c.owner.name}</Link></td>
                <td className="px-2"><AccountStatusBadge status={c.status} /></td>
                <td className="px-2">{cap(c.trustLevel)}</td>
                <td className="px-2 text-right tabular-nums">{c.followerCount.toLocaleString("en-US")}</td>
                <td className="px-2 text-right tabular-nums">{c.activeDealCount}</td>
                <td className={`px-4 text-right tabular-nums ${c.openReports ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{c.openReports}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={r.page} pageCount={r.pageCount} hrefFor={(p) => `/admin/channels${qs({ q, status, trust, verified: v, page: p })}`} />
    </>
  );
}
