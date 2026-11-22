import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StatCard } from "@/components/analytics/stat-card";
import { PageHeader } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_NAV } from "@/config/admin-nav";
import { requireStaffPage } from "@/server/auth/page-guards";
import { hasPermission, isOwner } from "@/server/auth/permissions";
import { adminOverview } from "@/server/modules/admin/overview";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default function AdminHome() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const { actor } = await requireStaffPage("/admin");
  const o = await adminOverview(actor);
  const sections = ADMIN_NAV.filter((i) => i.href !== "/admin" && (i.owner ? isOwner(actor) : !i.permission || hasPermission(actor, i.permission)));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Admin" description={`Signed in as ${actor.platformRole === "OWNER" ? "the owner" : "an admin"}. You see the sections your role allows.`} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {o.map((s) => (
          <StatCard key={s.label} label={s.label} value={s.value} hint={s.hint} />
        ))}
      </ul>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="group flex h-full items-start justify-between gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm">
              <span className="flex flex-col gap-1">
                <span className="font-medium">{s.label}</span>
                {s.description ? <span className="text-sm text-muted-foreground">{s.description}</span> : null}
              </span>
              <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
