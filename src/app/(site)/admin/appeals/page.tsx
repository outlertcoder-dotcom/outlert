import { Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppealDecision } from "@/components/admin/appeal-decision";
import { PageHeader } from "@/components/dashboard/page-header";
import { Pagination } from "@/components/deals/pagination";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ACTION_LABEL } from "@/lib/moderation/policy";
import { dealPathSegment } from "@/lib/slug";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { appealQueue } from "@/server/modules/trust/appeals";

export const metadata: Metadata = { title: "Appeals", robots: { index: false, follow: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const date = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const REVERSIBLE = new Set(["REMOVE_DEAL", "SUSPEND_CHANNEL", "CHANGE_TRUST_LEVEL", "REVOKE_VERIFICATION"]);

export default function AppealsPage({ searchParams }: PageProps<"/admin/appeals">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Appeals" description="Members asking us to reconsider. The moderator who made a decision can't decide its appeal." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/appeals">["searchParams"] }) {
  await connection();
  const { actor } = await requirePermissionPage("APPEALS_DECIDE", "/admin/appeals");
  const sp = await searchParams;
  const s = one(sp.status);
  const status = s === "UPHELD" || s === "OVERTURNED" ? s : "OPEN";
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const q = await appealQueue({ status, page });
  const tab = (k: typeof status, label: string) => (
    <Link href={k === "OPEN" ? "/admin/appeals" : `/admin/appeals?status=${k}`} aria-current={status === k ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", status === k ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-accent")}>
      {label}
    </Link>
  );
  return (
    <>
      <nav aria-label="Appeal status" className="inline-flex w-fit gap-1 rounded-lg border bg-card p-0.5">
        {tab("OPEN", "Open")}
        {tab("OVERTURNED", "Overturned")}
        {tab("UPHELD", "Upheld")}
      </nav>
      {q.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-12 text-center">
          <Scale className="size-10 text-muted-foreground" aria-hidden />
          <p className="font-medium">{status === "OPEN" ? "No open appeals" : "Nothing here yet"}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {q.items.map((a) => (
            <li key={a.id} className="grid gap-4 rounded-xl border bg-card p-5 shadow-xs lg:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="muted">{ACTION_LABEL[a.action.type]}</Badge>
                  <span className="text-xs text-muted-foreground">
                    Decided {date(a.action.createdAt)} by {a.action.actor.name}
                  </span>
                </div>
                <p className="text-sm">
                  {a.action.deal ? (
                    <>
                      Deal: <Link className="font-medium hover:underline" href={`/deals/${dealPathSegment(a.action.deal.slug, a.action.deal.shortId)}`}>{a.action.deal.title}</Link> <span className="text-muted-foreground">({a.action.deal.status.toLowerCase()})</span>
                    </>
                  ) : a.action.channel ? (
                    <>
                      Channel: <Link className="font-medium hover:underline" href={`/admin/channels/${a.action.channel.id}`}>@{a.action.channel.handle}</Link>
                    </>
                  ) : null}
                </p>
                {a.action.publicMessage ? <p className="text-sm text-muted-foreground">Member was told: {a.action.publicMessage}</p> : null}
                {a.action.internalNote ? <p className="rounded-md bg-muted/60 p-2.5 text-xs">Staff note: {a.action.internalNote}</p> : null}
              </div>
              <div className="flex flex-col gap-3 lg:border-l lg:pl-5">
                <p className="text-sm">
                  <Link href={`/admin/users/${a.appellant.id}`} className="font-medium hover:underline">
                    {a.appellant.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">appealed {date(a.createdAt)}:</span>
                </p>
                <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-line">{a.message}</blockquote>
                {a.status === "OPEN" ? (
                  <AppealDecision appealId={a.id} ownAction={a.action.actorId === actor.id} reversible={REVERSIBLE.has(a.action.type)} />
                ) : (
                  <p className="text-sm">
                    <Badge variant={a.status === "OVERTURNED" ? "success" : "muted"}>{a.status === "OVERTURNED" ? "Overturned" : "Upheld"}</Badge> <span className="text-muted-foreground">by {a.reviewer?.name ?? "—"}{a.decidedAt ? `, ${date(a.decidedAt)}` : ""}</span>
                    {a.decisionNote ? <span className="mt-1 block text-muted-foreground">{a.decisionNote}</span> : null}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={q.page} pageCount={q.pageCount} hrefFor={(p) => `/admin/appeals?${status !== "OPEN" ? `status=${status}&` : ""}page=${p}`} />
    </>
  );
}
