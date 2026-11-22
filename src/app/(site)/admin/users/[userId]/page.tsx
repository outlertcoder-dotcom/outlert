import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountStatusBadge, RoleBadge } from "@/components/admin/account-status";
import { ReinstateUserButton, SuspendUserButton, WarnUserButton } from "@/components/admin/enforcement";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AppError } from "@/lib/errors";
import { ACTION_LABEL } from "@/lib/moderation/policy";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { canActOnUser, canSuspendUser, hasPermission } from "@/server/auth/permissions";
import { userDetail } from "@/server/modules/admin/directory";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Member · Admin", robots: { index: false, follow: false } };
export function generateStaticParams() {
  return [{ userId: "__none__" }];
}
const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default function UserPage({ params }: PageProps<"/admin/users/[userId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/users/[userId]">["params"] }) {
  await connection();
  const { actor } = await requirePermissionPage("USERS_VIEW", "/admin/users");
  const { userId } = await params;
  const u = await userDetail(userId).catch((e) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const canAct = canActOnUser(actor, u);
  const canWarn = canAct && (hasPermission(actor, "USERS_SUSPEND") || hasPermission(actor, "REPORTS_REVIEW"));
  const canSuspend = canSuspendUser(actor, u);
  const facts: [string, React.ReactNode][] = [
    ["Email", <>{u.email} {u.emailVerified ? <Badge variant="success">Verified</Badge> : <Badge variant="warning">Unverified</Badge>}</>],
    ["Sign-in", [u.accounts.some((a) => a.providerId === "credential") && "Password", u.accounts.some((a) => a.providerId === "google") && "Google"].filter(Boolean).join(", ") + (u.twoFactorEnabled ? " · two-step on" : "")],
    ["Joined", date(u.createdAt)],
    ["Last active", date(u.lastActiveAt)],
    ["Location", [u.postalCode, u.countryCode].filter(Boolean).join(", ") || "—"],
    ["Activity", `${u._count.follows} following · ${u._count.savedDeals} saved · ${u._count.reports} reports filed`],
    ["Active sessions", u._count.sessions],
    ["Reports against their channels", u.reportsAgainst],
  ];
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/admin/users" className="hover:underline">Members</Link> / <span className="text-foreground">{u.name}</span>
      </nav>
      <PageHeader
        title={u.name}
        description={undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            {canWarn && u.status === "ACTIVE" ? <WarnUserButton userId={u.id} name={u.name} /> : null}
            {canSuspend && u.status === "ACTIVE" ? <SuspendUserButton userId={u.id} name={u.name} canSuspendChannels={hasPermission(actor, "CHANNELS_SUSPEND")} hasChannel={u.channels.length > 0} /> : null}
            {canSuspend && (u.status === "SUSPENDED" || u.status === "BANNED") ? <ReinstateUserButton userId={u.id} /> : null}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <AccountStatusBadge status={u.status} until={u.suspendedUntil} />
        <RoleBadge role={u.platformRole} />
        {!canAct && u.id !== actor.id ? <span className="text-xs text-muted-foreground">You can&apos;t take action on this account (same or higher role).</span> : null}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Section id="facts" title="Account">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <Section id="channels" title="Channels">
          {u.channels.length === 0 ? (
            <p className="text-sm text-muted-foreground">No channel.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {u.channels.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <span>
                    <Link href={`/admin/channels/${c.id}`} className="font-medium hover:underline">{c.name}</Link> <span className="text-sm text-muted-foreground">@{c.handle}</span>
                    <span className="block text-xs text-muted-foreground">{c.followerCount} followers · {c.activeDealCount} live deals · {c.trustLevel.toLowerCase()}{c.verificationStatus === "VERIFIED" ? " · verified" : ""}</span>
                  </span>
                  <AccountStatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <Section id="history" title="Moderation history">
        {u.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing on record.</p>
        ) : (
          <ol className="-my-2 divide-y text-sm">
            {u.history.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 py-3">
                <span>
                  <span className="font-medium">{ACTION_LABEL[h.type]}</span>
                  {h.deal ? <> · {h.deal.title}</> : null} <span className="text-xs text-muted-foreground">· {date(h.createdAt)} by {h.actor.name}</span>
                  {h.appeals[0] ? <Badge variant={h.appeals[0].status === "OVERTURNED" ? "success" : "muted"} className="ml-2">Appeal {h.appeals[0].status.toLowerCase()}</Badge> : null}
                </span>
                {h.publicMessage ? <span className="text-muted-foreground">{h.publicMessage}</span> : null}
                {h.internalNote ? <span className="text-xs">Staff note: {h.internalNote}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
