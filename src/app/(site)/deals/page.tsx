import type { Metadata } from "next";
import { Suspense } from "react";
import { DealListing } from "@/components/deals/deal-listing";
import { DealGridSkeleton } from "@/components/deals/deal-grid";
import { parseFilters, SORT_LABELS } from "@/lib/deals/filters";

export const metadata: Metadata = {
  title: "All deals",
  description: "Browse current deals from local shops, restaurants, service providers and online stores.",
  alternates: { canonical: "/deals" },
};

export default function DealsPage({ searchParams }: PageProps<"/deals">) {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-title">
          <Suspense fallback="Deals">
            <Heading searchParams={searchParams} />
          </Suspense>
        </h1>
        <p className="mt-1 text-muted-foreground">Current discounts from local shops and online stores. You buy straight from the seller.</p>
      </header>
      <Suspense fallback={<DealGridSkeleton count={12} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Heading({ searchParams }: { searchParams: PageProps<"/deals">["searchParams"] }) {
  const f = parseFilters(await searchParams);
  if (f.sort === "trending") return "Trending deals";
  if (f.sort && f.sort !== "newest") return `Deals · ${SORT_LABELS[f.sort]}`;
  if (f.how === "local") return "Local deals";
  if (f.how === "online") return "Online deals";
  return "Deals";
}

async function Results({ searchParams }: { searchParams: PageProps<"/deals">["searchParams"] }) {
  const f = parseFilters(await searchParams);
  return <DealListing filters={{ ...f, q: undefined }} basePath="/deals" surface="deals" />;
}
