import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ClearHistoryButton } from "@/components/deals/clear-history-button";
import { DealGrid, DealGridSkeleton } from "@/components/deals/deal-grid";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { requireUserPage } from "@/server/auth/page-guards";
import { historyPage } from "@/server/modules/deals/queries";

export const metadata: Metadata = { title: "Viewing history", robots: { index: false } };

export default function HistoryPage({ searchParams }: PageProps<"/dashboard/history">) {
  return (
    <Suspense fallback={<DealGridSkeleton />}>
      <HistoryList searchParams={searchParams} />
    </Suspense>
  );
}

async function HistoryList({ searchParams }: { searchParams: PageProps<"/dashboard/history">["searchParams"] }) {
  await connection();
  const { actor } = await requireUserPage("/dashboard/history");
  const page = Math.max(1, Math.min(500, Number((await searchParams).page) || 1));
  const result = await historyPage(actor.id, page);
  return (
    <>
      <PageHeader title="Viewing history" description="Deals you've opened, most recent first. Only you can see this." actions={result.total > 0 ? <ClearHistoryButton /> : undefined} />
      {result.total === 0 ? (
        <EmptyState
          icon={History}
          title="Nothing here yet"
          description="Deals you open will show up here so you can find them again."
          action={
            <Button asChild>
              <Link href="/deals">Browse deals</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <DealGrid deals={result.items} now={result.now} surface="history" />
          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => (p === 1 ? "/dashboard/history" : `/dashboard/history?page=${p}`)} />
        </div>
      )}
    </>
  );
}
