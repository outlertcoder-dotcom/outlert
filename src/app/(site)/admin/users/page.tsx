import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountStatusBadge, RoleBadge } from "@/components/admin/account-status";
import { cap, ListFilters, qs } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { Pagination } from "@/components/deals/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import type { AccountStatus, PlatformRole } from "@/generated/prisma/enums";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { listUsers } from "@/server/modules/admin/directory";

export const metadata: Metadata = { title: "Members · Admin", robots: { index: false, follow: false } };
const STATUSES: AccountStatus[] = ["ACTIVE", "SUSPENDED", "BANNED", "DEACTIVATED"];
const ROLES: PlatformRole[] = ["USER", "ADMIN", "OWNER"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Members" description="Find an account by name, email or @channel." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  await connection();
  await requirePermissionPage("USERS_VIEW", "/admin/users");
  const sp = await searchParams;
  const q = one(sp.q);
  const status = STATUSES.find((s) => s === one(sp.status));
  const role = ROLES.find((s) => s === one(sp.role));
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const r = await listUsers({ q, status, role, page });
  return (
    <>
      <ListFilters
        action="/admin/users"
        q={q}
        placeholder="Name, email or @channel"
        selects={[
          { name: "status", label: "Status", value: status, options: STATUSES.map((v) => ({ value: v, label: v === "BANNED" ? "Closed" : cap(v) })) },
          { name: "role", label: "Role", value: role, options: ROLES.map((v) => ({ value: v, label: v === "USER" ? "Member" : cap(v) })) },
        ]}
      />
      <p className="text-sm text-muted-foreground">{r.total.toLocaleString("en-US")} accounts</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">Member</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Channel</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Joined</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Last active</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Actions on record</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="px-4 py-2.5">
                  <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">{u.name}</Link> <RoleBadge role={u.platformRole} />
                  <span className="block text-xs text-muted-foreground">{u.email}{u.emailVerified ? "" : " · unverified"}</span>
                </td>
                <td className="px-2">{u.channels[0] ? `@${u.channels[0].handle}` : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-2"><AccountStatusBadge status={u.status} until={u.suspendedUntil} /></td>
                <td className="px-2 text-muted-foreground">{date(u.createdAt)}</td>
                <td className="px-2 text-muted-foreground">{date(u.lastActiveAt)}</td>
                <td className="px-4 text-right tabular-nums">{u._count.modTargets}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={r.page} pageCount={r.pageCount} hrefFor={(p) => `/admin/users${qs({ q, status, role, page: p })}`} />
    </>
  );
}
