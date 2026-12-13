import Link from "next/link";
import { Button } from "@/components/ui/button";
import { reviewCountLabel } from "@/lib/reviews";
import { formatDateTime } from "@/lib/time";
import { getViewer } from "@/server/auth/guards";
import { getDealReviews, getReviewSummary } from "@/server/modules/reviews/service";
import { FlagReviewButton, ReplyToReview } from "./review-actions";
import { ReviewForm } from "./review-form";
import { Stars } from "./stars";

/** "★★★★☆ 4.3 · 12 reviews" under the deal title; links to the reviews section. Render inside <Suspense>. */
export async function ReviewSummaryLink({ dealId }: { dealId: string }) {
  const s = await getReviewSummary(dealId);
  if (s.count === 0 || s.average === null) return null;
  return (
    <a href="#reviews" className="-mt-2 inline-flex items-center gap-2 text-sm hover:underline">
      <Stars value={s.average} />
      <span className="font-semibold tabular-nums">{s.average.toFixed(1)}</span>
      <span className="text-muted-foreground">· {reviewCountLabel(s.count)}</span>
    </a>
  );
}

/** Reviews section of a deal page (per viewer, not cached). Render inside <Suspense>. */
export async function DealReviews({ dealId, path }: { dealId: string; path: string }) {
  const viewer = await getViewer();
  const r = await getDealReviews(dealId, viewer?.id ?? null);

  return (
    <section id="reviews" aria-labelledby="reviews-heading" className="flex scroll-mt-24 flex-col gap-5">
      <h2 id="reviews-heading" className="text-lg font-bold tracking-tight">
        Reviews{" "}
        {r.count > 0 ? (
          <span className="font-normal text-muted-foreground">({r.count.toLocaleString("en-US")})</span>
        ) : null}
      </h2>

      <div
        className={`grid gap-6 lg:gap-10 ${r.items.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]" : ""}`}
      >
        <div className="flex flex-col gap-4">
          {r.average !== null ? (
            <div className="flex items-center gap-4">
              <span className="text-4xl font-bold tabular-nums">{r.average.toFixed(1)}</span>
              <div className="flex flex-col gap-1">
                <Stars value={r.average} className="text-lg" />
                <span className="text-sm text-muted-foreground">{reviewCountLabel(r.count)}</span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No reviews yet.</p>
          )}
          {r.count > 0 ? (
            <ul className="flex flex-col gap-1.5" aria-label="Ratings breakdown">
              {r.distribution.map((d) => (
                <li key={d.stars} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="w-10 tabular-nums">{d.stars} star</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-warning"
                      style={{ width: `${(d.count / r.count) * 100}%` }}
                    />
                  </span>
                  <span className="w-8 text-right tabular-nums">{d.count}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {r.isOwner ? (
            <p className="rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
              This is your deal. You can reply to reviews, but you can&apos;t review it yourself.
            </p>
          ) : viewer ? (
            <ReviewForm dealId={dealId} initial={r.mine} />
          ) : (
            <div className="@container rounded-xl border p-4 text-sm">
              <div className="flex flex-col gap-3 @md:flex-row @md:items-center @md:justify-between">
                <div>
                  <p className="font-semibold">Bought this deal?</p>
                  <p className="text-muted-foreground">Sign in to rate it and help others.</p>
                </div>
                <Button asChild size="sm" variant="outline" className="self-start @md:self-auto">
                  <Link href={`/login?next=${encodeURIComponent(`${path}#reviews`)}`}>Sign in to review</Link>
                </Button>
              </div>
            </div>
          )}
        </div>

        {r.items.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {r.items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1.5 py-4 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <Stars value={item.rating} />
                  <span className="font-medium">{item.authorName}</span>
                  {item.mine ? (
                    <span className="rounded bg-primary-soft px-1.5 text-xs text-primary-soft-foreground">You</span>
                  ) : null}
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(item.createdAt, { style: "date" })}
                    {item.edited ? " · edited" : ""}
                  </span>
                </div>
                {item.body ? (
                  <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">{item.body}</p>
                ) : null}
                {item.reply ? (
                  <div className="mt-1 rounded-lg border-l-2 border-primary bg-muted/40 px-3 py-2 text-sm">
                    <p className="text-xs font-semibold">Reply from the seller</p>
                    <p className="mt-0.5 whitespace-pre-line text-foreground/90">{item.reply}</p>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-1">
                  {r.isOwner ? <ReplyToReview reviewId={item.id} existing={item.reply} /> : null}
                  {viewer && !item.mine && !r.isOwner ? (
                    <FlagReviewButton reviewId={item.id} initialFlagged={item.flaggedByMe} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

export function DealReviewsSkeleton() {
  return <div className="h-48 animate-pulse rounded-xl bg-muted" role="status" aria-label="Loading reviews" />;
}
