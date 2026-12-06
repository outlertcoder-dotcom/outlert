import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { DealGrid, DealGridSkeleton } from "@/components/deals/deal-grid";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { requireUserPage } from "@/server/auth/page-guards";
import { savedDealsPage } from "@/server/modules/deals/queries";

export const metadata: Metadata = { title: "Saved deals", robots: { index: false } };

export default function SavedPage({ searchParams }: PageProps<"/dashboard/saved">) {
  return (
    <>
      <PageHeader title="Saved deals" description="Deals you bookmarked. We'll remind you before they end." />
      <Suspense fallback={<DealGridSkeleton />}>
        <SavedList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SavedList({ searchParams }: { searchParams: PageProps<"/dashboard/saved">["searchParams"] }) {
  await connection();
  const { actor } = await requireUserPage("/dashboard/saved");
  const page = Math.max(1, Math.min(500, Number((await searchParams).page) || 1));
  const result = await savedDealsPage(actor.id, page);
  if (result.total === 0) {
    return (
      <EmptyState
        icon={Bookmark}
        title="No saved deals yet"
        description="Tap the bookmark on any deal to keep it here."
        action={
          <Button asChild>
            <Link href="/deals">Browse deals</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {result.total} saved deal{result.total === 1 ? "" : "s"}
      </p>
      <DealGrid deals={result.items} now={result.now} surface="saved" showSave />
      <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => (p === 1 ? "/dashboard/saved" : `/dashboard/saved?page=${p}`)} />
    </div>
  );
}
