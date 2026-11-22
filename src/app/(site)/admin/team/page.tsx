import { ShieldCheck, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddAdminButton, EditAccessButton, RoleButton } from "@/components/admin/team-manager";
import { PERMISSION_INFO } from "@/lib/moderation/policy";
import { RoleBadge } from "@/components/admin/account-status";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerPage } from "@/server/auth/page-guards";
import { PERMISSION_PRESETS } from "@/server/auth/permissions";
import { listStaff } from "@/server/modules/admin/team";

export const metadata: Metadata = { title: "Team · Admin", robots: { index: false, follow: false } };

export default function TeamPage() {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Team />
      </Suspense>
    </div>
  );
}

async function Team() {
  await connection();
  const { actor } = await requireOwnerPage("/admin/team");
  const staff = await listStaff();
  return (
    <>
      <PageHeader title="Team" description="Owners can do everything. Admins only have the access you give them. Every change is in the audit log." actions={<AddAdminButton presets={PERMISSION_PRESETS} />} />
      <ul className="flex flex-col gap-3">
        {staff.map((s) => (
          <li key={s.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/admin/users/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                <RoleBadge role={s.platformRole} />
                {s.id === actor.id ? <Badge variant="muted">You</Badge> : null}
                {s.twoFactorEnabled ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success"><ShieldCheck className="size-3.5" aria-hidden /> Two-step on</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-[color-mix(in_oklab,var(--warning)_72%,black)] dark:text-warning"><ShieldAlert className="size-3.5" aria-hidden /> Two-step off</span>
                )}
              </div>
              <span className="text-sm text-muted-foreground">{s.email}</span>
              {s.platformRole === "ADMIN" ? (
                <ul className="flex flex-wrap gap-1" aria-label="Permissions">
                  {s.permissions.map((p) => (
                    <li key={p}><Badge variant="outline">{PERMISSION_INFO[p].label}</Badge></li>
                  ))}
                </ul>
              ) : (
                <span className="text-xs text-muted-foreground">All permissions</span>
              )}
            </div>
            {s.id !== actor.id ? (
              <div className="flex shrink-0 flex-wrap gap-1">
                {s.platformRole === "ADMIN" ? (
                  <>
                    <EditAccessButton userId={s.id} name={s.name} current={s.permissions} presets={PERMISSION_PRESETS} />
                    <RoleButton userId={s.id} name={s.name} to="OWNER" />
                  </>
                ) : (
                  <RoleButton userId={s.id} name={s.name} to="ADMIN" />
                )}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Ask every team member to turn on two-step verification. Admin sessions follow the same sign-in rules as everyone else.</p>
    </>
  );
}
