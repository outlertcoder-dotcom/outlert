import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { qs } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { auditActionGroups, listAudit } from "@/server/modules/admin/directory";

export const metadata: Metadata = { title: "Audit log", robots: { index: false, follow: false } };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Audit log" description="Every sensitive change: who did it, when, and what it was before and after. Entries can't be edited or deleted." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Log searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Json({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>;
  if (typeof value !== "object") return <span className="font-mono text-xs">{String(value)}</span>;
  const entries = Object.entries(value as Record<string, unknown>);
  return (
    <dl className="grid max-w-72 grid-cols-[auto_minmax(0,1fr)] gap-x-2 font-mono text-[11px] leading-snug">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="truncate" title={typeof v === "string" ? v : JSON.stringify(v)}>{typeof v === "string" ? v : JSON.stringify(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Log({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  await connection();
  await requirePermissionPage("AUDIT_VIEW", "/admin/audit");
  const sp = await searchParams;
  const f = { action: one(sp.action), actor: one(sp.actor), entity: one(sp.entity), before: one(sp.before) };
  const [r, groups] = await Promise.all([listAudit(f), auditActionGroups()]);
  return (
    <>
      <form action="/admin/audit" method="get" role="search" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Area
          <Select name="action" defaultValue={f.action ?? ""} className="w-40">
            <option value="">All</option>
            {groups.map((g) => (
              <option key={g} value={`${g}.`}>
                {g}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Staff email
          <Input name="actor" defaultValue={f.actor} className="w-56" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Item id
          <Input name="entity" defaultValue={f.entity} className="w-56" />
        </label>
        <Button type="submit" variant="outline">Apply</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">When (UTC)</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Who</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Action</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Item</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Before</th>
              <th scope="col" className="px-4 py-2.5 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((e) => (
              <tr key={e.id} className="border-b align-top last:border-0">
                <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">{e.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                <td className="px-2 py-2.5">{e.actor ? <Link href={`/admin/users/${e.actor.id}`} className="hover:underline">{e.actor.name}</Link> : <span className="text-muted-foreground">System</span>}</td>
                <td className="px-2 py-2.5 font-mono text-xs">{e.action}</td>
                <td className="px-2 py-2.5 text-xs"><span className="text-muted-foreground">{e.entityType}</span><br /><Link href={`/admin/audit${qs({ entity: e.entityId })}`} className="font-mono hover:underline">{e.entityId.slice(0, 14)}</Link></td>
                <td className="px-2 py-2.5"><Json value={e.before} /></td>
                <td className="px-4 py-2.5"><Json value={e.after} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.next ? (
        <Button asChild variant="outline" className="self-center">
          <Link href={`/admin/audit${qs({ ...f, before: r.next })}`}>Older entries</Link>
        </Button>
      ) : null}
    </>
  );
}
