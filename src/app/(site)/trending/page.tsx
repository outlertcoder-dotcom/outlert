import type { Metadata } from "next";
import { Suspense } from "react";
import { DealGridSkeleton } from "@/components/deals/deal-grid";
import { DealListing } from "@/components/deals/deal-listing";
import { parseFilters } from "@/lib/deals/filters";

export const metadata: Metadata = {
  title: "Trending deals",
  description: "The deals people are viewing, saving and sharing most right now.",
  alternates: { canonical: "/trending" },
};

export default function TrendingPage({ searchParams }: PageProps<"/trending">) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-title">Trending deals</h1>
        <p className="mt-1 text-sm text-muted-foreground">Most viewed, saved and shared in the last few days.</p>
      </div>
      <Suspense fallback={<DealGridSkeleton count={12} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/trending">["searchParams"] }) {
  const f = parseFilters(await searchParams);
  return <DealListing filters={{ ...f, q: undefined, sort: f.sort ?? "trending" }} basePath="/trending" surface="trending" />;
}
