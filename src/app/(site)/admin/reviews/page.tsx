import { ExternalLink, Flag, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FlaggedReviewActions } from "@/components/admin/flagged-review-actions";
import { PageHeader } from "@/components/dashboard/page-header";
import { Stars } from "@/components/reviews/stars";
import { EmptyState } from "@/components/states/empty-state";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/time";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { listFlaggedReviews } from "@/server/modules/reviews/service";

export const metadata: Metadata = { title: "Flagged reviews", robots: { index: false, follow: false } };

export default function FlaggedReviewsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Flagged reviews"
        description="Deal reviews members flagged, most-flagged first. Remove takes the review down and updates the deal's rating; Keep clears the flags."
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <FlaggedList />
      </Suspense>
    </div>
  );
}

async function FlaggedList() {
  const { actor } = await requirePermissionPage("DEALS_MODERATE", "/admin/reviews");
  const rows = await listFlaggedReviews(actor);
  if (rows.length === 0)
    return <EmptyState icon={Star} title="No flagged reviews" description="Reviews members flag will show up here." />;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Stars value={r.rating} />
            <Badge variant="warning">
              <Flag aria-hidden /> {r.flagCount} flag{r.flagCount === 1 ? "" : "s"}
            </Badge>
            <span className="text-muted-foreground">
              by {r.author.name || "member"} ({r.author.email}) · {formatRelative(r.createdAt)}
            </span>
          </div>
          {r.body ? (
            <p className="text-sm whitespace-pre-line">{r.body}</p>
          ) : (
            <p className="text-sm text-muted-foreground italic">Rating only, no text.</p>
          )}
          <Link
            href={`${r.dealHref}#reviews`}
            className="inline-flex items-center gap-1 self-start text-sm text-primary hover:underline"
          >
            {r.deal.title} <ExternalLink className="size-3.5" aria-hidden />
          </Link>
          <FlaggedReviewActions reviewId={r.id} />
        </li>
      ))}
    </ul>
  );
}
