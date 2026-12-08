import type { Metadata } from "next";
import { Suspense } from "react";
import { DealGridSkeleton } from "@/components/deals/deal-grid";
import { DealListing } from "@/components/deals/deal-listing";
import { HeaderSearch } from "@/components/search/header-search";
import { SaveSearchButton } from "@/components/search/save-search-button";
import { parseFilters } from "@/lib/deals/filters";
import { getViewer } from "@/server/auth/guards";
import { isSaved, normaliseQuery } from "@/server/modules/discovery/saved-searches";

// Search result pages are thin/duplicate content for crawlers.
export const metadata: Metadata = { title: "Search deals", robots: { index: false, follow: true } };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="flex flex-col gap-5">
      <div className="md:hidden">
        <Suspense fallback={null}>
          <HeaderSearch />
        </Suspense>
      </div>
      <Suspense fallback={<DealGridSkeleton count={12} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const f = parseFilters(await searchParams);
  const query = normaliseQuery(f);
  const viewer = await getViewer();
  const saved = viewer && query ? await isSaved(viewer.id, f) : false;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-title">{f.q ? <>Results for &ldquo;{f.q}&rdquo;</> : "Search deals"}</h1>
        {query ? <SaveSearchButton params={Object.fromEntries(new URLSearchParams(query))} saved={saved} signedIn={Boolean(viewer)} returnTo={`/search${query}`} /> : null}
      </div>
      <DealListing filters={f} basePath="/search" surface="search" />
    </>
  );
}
