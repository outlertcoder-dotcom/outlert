import { EyeOff, Flag, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DismissReportsButton, RemoveDealButton, SuspendChannelButton, WarnUserButton } from "@/components/admin/enforcement";
import { PageHeader } from "@/components/dashboard/page-header";
import { Pagination } from "@/components/deals/pagination";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { hasPermission } from "@/server/auth/permissions";
import { reportQueue } from "@/server/modules/trust/reports";

export const metadata: Metadata = { title: "Reports", robots: { index: false, follow: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const ago = (iso: string) => {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export default function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reports" description="Reports on the same deal or channel are grouped. Most-reported and oldest first." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Queue({ searchParams }: { searchParams: PageProps<"/admin/reports">["searchParams"] }) {
  await connection();
  const { actor } = await requirePermissionPage("REPORTS_REVIEW", "/admin/reports");
  const sp = await searchParams;
  const kind = one(sp.kind) === "deal" ? "deal" : one(sp.kind) === "channel" ? "channel" : undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const q = await reportQueue({ kind, page });
  const can = { remove: hasPermission(actor, "DEALS_REMOVE"), suspendChannel: hasPermission(actor, "CHANNELS_SUSPEND") };
  const tab = (k: string | undefined, label: string) => (
    <Link href={k ? `/admin/reports?kind=${k}` : "/admin/reports"} aria-current={kind === k ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", kind === k ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-accent")}>
      {label}
    </Link>
  );

  return (
    <>
      <nav aria-label="Report type" className="inline-flex w-fit gap-1 rounded-lg border bg-card p-0.5">
        {tab(undefined, "All")}
        {tab("deal", "Deals")}
        {tab("channel", "Channels")}
      </nav>
      {q.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-12 text-center">
          <ShieldCheck className="size-10 text-success" aria-hidden />
          <p className="font-medium">No open reports</p>
          <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {q.items.map((g) => {
            const ids = g.reports.map((r) => r.id);
            return (
              <li key={g.key} className="rounded-xl border bg-card shadow-xs">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
                  {g.deal?.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.deal.image} alt="" className="size-20 shrink-0 rounded-lg object-cover" />
                  ) : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={g.reporters >= 3 ? "destructive" : "warning"}>
                        <Flag aria-hidden /> {g.reporters} {g.reporters === 1 ? "member" : "members"}
                      </Badge>
                      <Badge variant="muted">{g.kind === "deal" ? "Deal" : "Channel"}</Badge>
                      {g.deal?.hidden ? (
                        <Badge variant="outline">
                          <EyeOff aria-hidden /> Hidden until reviewed
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">First {ago(g.first)} · latest {ago(g.last)}</span>
                    </div>
                    <h2 className="text-base font-semibold">
                      {g.deal ? (
                        <Link href={g.deal.href} className="hover:underline">
                          {g.deal.title}
                        </Link>
                      ) : (
                        <Link href={`/channels/${g.channel.handle}`} className="hover:underline">
                          {g.channel.name}
                        </Link>
                      )}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      <Link href={`/admin/channels/${g.channel.id}`} className="font-medium text-foreground hover:underline">
                        @{g.channel.handle}
                      </Link>{" "}
                      · {g.channel.trustLevel.toLowerCase()} · {g.channel.deals} deals · since {new Date(g.channel.since).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                      {g.channel.priorActions ? <span className="font-medium text-destructive"> · {g.channel.priorActions} earlier moderation actions</span> : null}
                      {g.channel.status !== "ACTIVE" ? <span className="font-medium text-destructive"> · channel {g.channel.status.toLowerCase()}</span> : null}
                    </p>
                    <ul className="flex flex-wrap gap-1.5" aria-label="Reasons">
                      {g.reasons.map((r) => (
                        <li key={r.reason}>
                          <Badge variant="outline">
                            {r.label} <span className="tabular-nums text-muted-foreground">×{r.n}</span>
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <details className="group border-t">
                  <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-primary hover:underline">Read {g.reports.length} report{g.reports.length === 1 ? "" : "s"}</summary>
                  <ul className="flex flex-col gap-3 px-5 pb-4">
                    {g.reports.map((r) => (
                      <li key={r.id} className="rounded-lg bg-muted/50 p-3 text-sm">
                        <span className="font-medium">{g.reasons.find((x) => x.reason === r.reason)?.label}</span> <span className="text-xs text-muted-foreground">· {ago(r.at)}</span>
                        {r.details ? <p className="mt-1 whitespace-pre-line text-muted-foreground">{r.details}</p> : null}
                      </li>
                    ))}
                  </ul>
                </details>
                <div className="flex flex-wrap gap-2 border-t bg-muted/30 px-5 py-3">
                  <DismissReportsButton reportIds={ids} />
                  <WarnUserButton userId={g.channel.owner.id} name={g.channel.owner.name} reportIds={ids} />
                  {g.deal && can.remove && ["PUBLISHED", "PAUSED", "EXPIRED", "PENDING_REVIEW"].includes(g.deal.status) ? <RemoveDealButton dealId={g.deal.id} title={g.deal.title} reportIds={ids} /> : null}
                  {can.suspendChannel && g.channel.status === "ACTIVE" ? <SuspendChannelButton channelId={g.channel.id} handle={g.channel.handle} reportIds={ids} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={q.page} pageCount={q.pageCount} hrefFor={(p) => `/admin/reports?${kind ? `kind=${kind}&` : ""}page=${p}`} />
    </>
  );
}
