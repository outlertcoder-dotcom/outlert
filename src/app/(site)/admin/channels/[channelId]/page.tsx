import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountStatusBadge } from "@/components/admin/account-status";
import { ReinstateChannelButton, SuspendChannelButton, TrustLevelControl, VerificationControl, WarnUserButton } from "@/components/admin/enforcement";
import { DealStatusBadge } from "@/components/business/deals/status-badge";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AppError } from "@/lib/errors";
import { ACTION_LABEL } from "@/lib/moderation/policy";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { canActOnUser, hasPermission } from "@/server/auth/permissions";
import { channelAdminDetail } from "@/server/modules/admin/directory";

export const metadata: Metadata = { title: "Channel · Admin", robots: { index: false, follow: false } };
export function generateStaticParams() {
  return [{ channelId: "__none__" }];
}
const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default function ChannelAdminPage({ params }: PageProps<"/admin/channels/[channelId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/channels/[channelId]">["params"] }) {
  await connection();
  const { actor } = await requirePermissionPage("CHANNELS_REVIEW", "/admin/channels");
  const { channelId } = await params;
  const c = await channelAdminDetail(channelId).catch((e) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const canAct = canActOnUser(actor, c.owner);
  const canSuspend = canAct && hasPermission(actor, "CHANNELS_SUSPEND");
  const openReports = (c.reports.OPEN ?? 0) + (c.reports.IN_REVIEW ?? 0);
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/admin/channels" className="hover:underline">Channels</Link> / <span className="text-foreground">@{c.handle}</span>
      </nav>
      <PageHeader
        title={c.name}
        description={`@${c.handle} · ${c.kind === "BUSINESS" ? "Business" : "Individual"} · since ${date(c.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href={`/channels/${c.handle}`}>View channel</Link></Button>
            {canAct && c.status === "ACTIVE" && (hasPermission(actor, "USERS_SUSPEND") || hasPermission(actor, "REPORTS_REVIEW")) ? <WarnUserButton userId={c.owner.id} name={c.owner.name} /> : null}
            {canSuspend && c.status === "ACTIVE" ? <SuspendChannelButton channelId={c.id} handle={c.handle} /> : null}
            {canSuspend && c.status === "SUSPENDED" ? <ReinstateChannelButton channelId={c.id} /> : null}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <AccountStatusBadge status={c.status} />
        {c.verificationStatus === "VERIFIED" ? <Badge variant="verified">Verified</Badge> : null}
        {openReports ? <Badge variant="destructive">{openReports} open reports</Badge> : null}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Section id="trust" title="Trust level" description="Controls which deals are reviewed first.">
          {canAct ? <TrustLevelControl channelId={c.id} level={c.trustLevel} /> : <p className="text-sm">{c.trustLevel.toLowerCase()}</p>}
        </Section>
        <Section id="verification" title="Verification" description={c.verifiedAt ? `Verified ${date(c.verifiedAt)}` : "Buyers see a badge on verified channels."}>
          {hasPermission(actor, "VERIFICATIONS_DECIDE") && c.owner.id !== actor.id ? <VerificationControl channelId={c.id} verified={c.verificationStatus === "VERIFIED"} /> : <p className="text-sm">{c.verificationStatus.toLowerCase()}</p>}
        </Section>
        <Section id="owner" title="Owner">
          <p className="text-sm">
            <Link href={`/admin/users/${c.owner.id}`} className="font-medium hover:underline">{c.owner.name}</Link>
            <span className="block text-muted-foreground">{c.owner.email}</span>
          </p>
          <div className="mt-2"><AccountStatusBadge status={c.owner.status} /></div>
        </Section>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="deals" title="Recent deals" description={Object.entries(c.dealCounts).map(([k, n]) => `${n} ${k.toLowerCase().replace("_", " ")}`).join(" · ") || undefined}>
          {c.deals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No deals.</p>
          ) : (
            <ul className="-my-2 divide-y text-sm">
              {c.deals.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Link href={d.href} className="min-w-0 truncate font-medium hover:underline">{d.title}</Link>
                  <DealStatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section id="history" title="Moderation history">
          {c.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing on record.</p>
          ) : (
            <ol className="-my-2 divide-y text-sm">
              {c.history.map((h) => (
                <li key={h.id} className="flex flex-col gap-0.5 py-2.5">
                  <span>
                    <span className="font-medium">{ACTION_LABEL[h.type]}</span>
                    {h.deal ? <> · {h.deal.title}</> : null} <span className="text-xs text-muted-foreground">· {date(h.createdAt)} by {h.actor.name}</span>
                  </span>
                  {h.internalNote ? <span className="text-xs text-muted-foreground">Staff note: {h.internalNote}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
    </div>
  );
}
