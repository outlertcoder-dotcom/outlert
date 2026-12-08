import { CalendarClock, Plus, Search, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DealRowActions } from "@/components/business/deals/deal-row-actions";
import { DealStatusBadge } from "@/components/business/deals/status-badge";
import { CategoryIcon } from "@/components/categories/category-icon";
import { PageHeader } from "@/components/dashboard/page-header";
import { offerParts } from "@/components/deals/offer";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { reviewNote } from "@/lib/deals/review-note";
import { dealPathSegment } from "@/lib/slug";
import { formatDateTime, formatRelative } from "@/lib/time";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { listOwnDeals, reviewProgress, SELLER_TABS, type SellerTab } from "@/server/modules/deals/manage";

export const metadata: Metadata = { title: "Your deals", robots: { index: false } };

const TAB_LABEL: Record<SellerTab, string> = { all: "All", live: "Live", review: "In review", drafts: "Drafts", paused: "Paused", expired: "Expired", rejected: "Needs changes", archived: "Archived" };

export default function DealsPage({ searchParams }: PageProps<"/business/deals">) {
  return (
    <>
      <PageHeader
        title="Deals"
        description="Create, publish and manage your deals."
        actions={
          <Button asChild>
            <Link href="/business/deals/new">
              <Plus aria-hidden /> New deal
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function List({ searchParams }: { searchParams: PageProps<"/business/deals">["searchParams"] }) {
  await connection();
  const { actor } = await requireChannelOwnerPage("/business/deals");
  const sp = await searchParams;
  const rawTab = one(sp.tab);
  const tab: SellerTab = rawTab && rawTab in SELLER_TABS ? (rawTab as SellerTab) : "all";
  const q = one(sp.q)?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(500, Number(one(sp.page)) || 1));
  const [r, progress] = await Promise.all([listOwnDeals(actor.id, { tab, q, page }), reviewProgress(actor.id)]);
  const note = progress && r.counts.review > 0 && (tab === "all" || tab === "review") ? reviewNote(progress) : null;
  const qs = (over: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    const m = { tab: tab === "all" ? undefined : tab, q, ...over };
    for (const [k, v] of Object.entries(m)) if (v !== undefined && v !== "" && !(k === "page" && String(v) === "1")) u.set(k, String(v));
    return `/business/deals${u.size ? `?${u}` : ""}`;
  };

  if (r.counts.all === 0 && r.counts.archived === 0) {
    return (
      <EmptyState
        icon={Tag}
        title="Post your first deal"
        description="It takes about two minutes: a title, the price, a photo and how buyers get it. Your followers are notified when it goes live."
        action={
          <Button asChild>
            <Link href="/business/deals/new">
              <Plus aria-hidden /> Create a deal
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Deal status" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-1 border-b">
          {(Object.keys(TAB_LABEL) as SellerTab[]).map((t) => (
            <li key={t} className="shrink-0">
              <Link
                href={qs({ tab: t === "all" ? undefined : t, page: undefined })}
                aria-current={t === tab ? "page" : undefined}
                className={cn("-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm font-medium", t === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
              >
                {TAB_LABEL[t]}
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums", t === tab ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted")}>{r.counts[t]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {note ? (
        <Callout tone="info" title={note.title}>
          {note.body}
        </Callout>
      ) : null}
      <form role="search" action="/business/deals" className="relative max-w-sm">
        {tab !== "all" ? <input type="hidden" name="tab" value={tab} /> : null}
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" name="q" defaultValue={q} placeholder="Search your deals" aria-label="Search your deals" className="h-9 w-full rounded-lg border bg-card pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </form>

      {r.items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{q ? `No deals match “${q}”.` : `No deals here.`}</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {r.items.map((d) => {
            const o = offerParts({ ...d, offerSummary: d.offerSummary });
            const href = d.status === "PUBLISHED" || d.status === "EXPIRED" ? `/deals/${dealPathSegment(d.slug, d.shortId)}` : null;
            const scheduled = d.status === "PUBLISHED" && d.startsAt !== null && new Date(d.startsAt).getTime() > r.now;
            return (
              <li key={d.id} className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/40 sm:gap-4 sm:p-4">
                <div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-tile sm:size-16">
                  {d.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized WebP thumbnail
                    <img src={d.thumb} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <CategoryIcon icon={d.category.icon} className="size-6 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={`/business/deals/${d.id}/edit`} className="truncate font-medium hover:underline">
                      {d.title}
                    </Link>
                    <DealStatusBadge status={d.status} scheduled={scheduled} />
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground tabular-nums">{o.price ?? o.label ?? "No price"}</span>
                    {o.off ? <span className="tabular-nums">{o.off}</span> : null}
                    <span>{d.category.name}</span>
                    {d.expiresAt ? (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3.5" aria-hidden />
                        {new Date(d.expiresAt).getTime() > r.now ? "Ends" : "Ended"} {formatDateTime(d.expiresAt, { style: "date" })}
                      </span>
                    ) : null}
                    <span>Updated {formatRelative(d.updatedAt)}</span>
                  </p>
                  {d.status === "REJECTED" && d.rejectionReason ? <p className="mt-1 line-clamp-2 text-xs text-destructive">{d.rejectionReason}</p> : null}
                </div>
                <dl className="hidden shrink-0 grid-cols-3 gap-4 text-right text-xs md:grid">
                  {[
                    ["Views", d.viewCount],
                    ["Clicks", d.clickCount],
                    ["Saves", d.saveCount],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-sm font-semibold tabular-nums">{Number(v).toLocaleString("en-US")}</dd>
                    </div>
                  ))}
                </dl>
                <DealRowActions dealId={d.id} status={d.status} title={d.title} href={href} />
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={r.page} pageCount={r.pageCount} hrefFor={(p) => qs({ page: p })} />
    </div>
  );
}
