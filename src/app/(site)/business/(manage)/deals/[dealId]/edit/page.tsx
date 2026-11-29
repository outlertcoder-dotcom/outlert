import { BarChart3, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DealEditor } from "@/components/business/deals/deal-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dealPathSegment } from "@/lib/slug";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { editorContext, getEditableDeal, toEditorCategories } from "@/server/modules/deals/manage";

export const metadata: Metadata = { title: "Edit deal", robots: { index: false } };

/** Rendered per request (owner-only); one placeholder param lets the shell prerender. */
export async function generateStaticParams() {
  return [{ dealId: "__none__" }];
}

export default function EditDealPage({ params }: PageProps<"/business/deals/[dealId]/edit">) {
  return (
    <Suspense fallback={<Skeleton className="h-[60vh] rounded-xl" />}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: PageProps<"/business/deals/[dealId]/edit">["params"] }) {
  await connection();
  const { dealId } = await params;
  const { actor } = await requireChannelOwnerPage(`/business/deals/${dealId}/edit`);
  const [deal, ctx, tree] = await Promise.all([getEditableDeal(actor.id, dealId), editorContext(actor.id), getCategoryTree()]);
  if (!deal || !ctx) notFound();
  const live = deal.status === "PUBLISHED" || deal.status === "EXPIRED";
  return (
    <>
      <PageHeader
        title={deal.status === "DRAFT" ? "Edit draft" : "Edit deal"}
        description={
          deal.publishedAt ? (
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 className="size-4" aria-hidden /> {deal.stats.views.toLocaleString("en-US")} views · {deal.stats.clicks.toLocaleString("en-US")} clicks · {deal.stats.saves.toLocaleString("en-US")} saves
            </span>
          ) : (
            "Only you can see drafts."
          )
        }
        actions={
          live ? (
            <Button asChild variant="outline">
              <a href={`/deals/${dealPathSegment(deal.slug, deal.shortId)}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden /> View deal<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          ) : undefined
        }
      />
      {deal.status === "REMOVED" || deal.status === "ARCHIVED" ? (
        <p className="rounded-xl border p-5 text-sm text-muted-foreground">{deal.status === "ARCHIVED" ? "This deal is archived. Restore it to drafts from your deals list to edit it." : "This deal was removed by moderators and can't be edited."}</p>
      ) : (
        <DealEditor dealId={deal.id} status={deal.status} rejectionReason={deal.rejectionReason} defaults={deal.form} previews={deal.previews} initialCity={deal.city} categories={toEditorCategories(tree)} channel={ctx} />
      )}
    </>
  );
}
