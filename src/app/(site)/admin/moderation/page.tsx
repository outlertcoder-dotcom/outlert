import { AlertTriangle, ExternalLink, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ReviewActions } from "@/components/admin/review-actions";
import { PageHeader } from "@/components/dashboard/page-header";
import { DealCard } from "@/components/deals/deal-card";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/time";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { moderationQueue } from "@/server/modules/moderation/service";

export const metadata: Metadata = { title: "Review queue", robots: { index: false, follow: false } };

const SIGNAL_TEXT: Record<string, string> = {
  DISCOUNT_IMPLAUSIBLE: "Discount of 90% or more",
  DISCOUNT_EXTREME: "Very large discount",
  DISCOUNT_HIGH: "Large discount",
  PRICE_VERY_HIGH: "Very high original price",
  OFF_PLATFORM_PAYMENT: "Asks for gift cards, wire transfer or crypto",
  PRESSURE_LANGUAGE: "Pressure or guarantee language",
  CONTACT_IN_TEXT: "Contact details or links in the text",
  TITLE_ALL_CAPS: "Title in capitals",
  TITLE_SPAMMY: "Spammy title",
  OUTBOUND_HOST_FLAGGED: "Links to a site with removed deals",
  OUTBOUND_HOST_PRIOR_REMOVAL: "Links to a site with a removed deal",
  DUPLICATE_TITLE: "Same title as another live deal",
  POSTING_VELOCITY: "Many deals in 24 hours",
};

export default function ModerationPage({ searchParams }: PageProps<"/admin/moderation">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Review queue" description="Deals waiting for a decision, riskiest first. Approving publishes the deal and notifies the seller and their followers." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Queue({ searchParams }: { searchParams: PageProps<"/admin/moderation">["searchParams"] }) {
  await connection();
  await requirePermissionPage("DEALS_MODERATE", "/admin/moderation");
  const page = Math.max(1, Math.min(200, Number((await searchParams).page) || 1));
  const q = await moderationQueue({ page });
  if (q.total === 0) return <EmptyState icon={ShieldCheck} title="Nothing to review" description="New submissions will show up here." />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{q.total} waiting</p>
      <ul className="flex flex-col gap-4">
        {q.items.map((it) => (
          <li key={it.card.id} className="grid gap-5 rounded-xl border bg-card p-5 md:grid-cols-[240px_minmax(0,1fr)]">
            <div inert>
              <DealCard deal={it.card} now={0} />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant={it.riskScore >= 50 ? "destructive" : it.riskScore >= 20 ? "warning" : "muted"}>Risk {it.riskScore}</Badge>
                <Badge variant="outline">{it.isEdit ? "Edit of a live deal" : "New deal"}</Badge>
                <span className="text-muted-foreground">
                  @{it.channel.handle} · {it.channel.trustLevel.toLowerCase()} · {it.channel.deals} deal{it.channel.deals === 1 ? "" : "s"} · submitted {formatRelative(it.submittedAt)}
                </span>
              </div>
              {it.signals.length ? (
                <ul className="flex flex-col gap-1 text-sm" aria-label="Automated checks">
                  {it.signals.map((s, i) => (
                    <li key={i} className={cn("flex items-center gap-2", s.severity === "HIGH" ? "text-destructive" : s.severity === "WARN" ? "text-warning" : "text-muted-foreground")}>
                      <AlertTriangle className="size-4 shrink-0" aria-hidden /> {SIGNAL_TEXT[s.code] ?? s.code}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No automated warnings. Reviewed because the channel is new.</p>
              )}
              <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Description{it.terms ? " & terms" : ""}</summary>
                <p className="mt-2 whitespace-pre-line text-muted-foreground">{it.description}</p>
                {it.terms ? <p className="mt-2 whitespace-pre-line text-muted-foreground">Terms: {it.terms}</p> : null}
              </details>
              {it.link ? (
                <p className="flex items-center gap-1.5 text-sm break-all">
                  <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <a href={it.link} target="_blank" rel="noopener noreferrer nofollow" className="text-primary hover:underline">
                    {it.link}
                  </a>
                </p>
              ) : null}
              <ReviewActions dealId={it.card.id} title={it.card.title} />
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={q.page} pageCount={q.pageCount} hrefFor={(p) => `/admin/moderation${p > 1 ? `?page=${p}` : ""}`} />
    </div>
  );
}
