import { MapPin, SearchX } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { filtersToQuery, type Filters } from "@/lib/deals/filters";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { areaFor, getDiscoveryContext } from "@/server/modules/deals/context";
import { listDeals } from "@/server/modules/deals/queries";
import { DealGrid } from "./deal-grid";
import { FilterBar } from "./filter-bar";
import { Pagination } from "./pagination";

/**
 * Shared results view for /deals, /search and category pages.
 * Default scope is "near" when we know where the visitor is: online deals plus
 * local deals within the radius. Must render inside <Suspense>.
 */
export async function DealListing({
  filters,
  basePath,
  surface,
  lockedCategory,
}: {
  filters: Filters;
  basePath: string;
  surface: string;
  lockedCategory?: boolean;
}) {
  const [ctx, tree] = await Promise.all([getDiscoveryContext(), getCategoryTree()]);
  const result = await listDeals(filters, { area: areaFor(ctx, filters), viewerId: ctx.viewerId });
  // A place named in the search ("pizza in Austin") replaces the visitor's location for these results.
  const area = result.area;
  const placeName = result.searchPlace?.kind === "city" ? result.searchPlace.label : (area?.city ?? ctx.location?.city);
  const categories = tree.map((c) => ({
    slug: c.slug,
    name: c.name,
    children: c.children.map((ch) => ({ slug: ch.slug, name: ch.name })),
  }));
  const hrefFor = (p: number) => `${basePath}${filtersToQuery(filters, { page: p })}`;
  const from = (result.page - 1) * 24 + 1;

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        filters={filters}
        sort={result.sort}
        categories={categories}
        lockedCategory={lockedCategory}
        near={{
          label: result.searchPlace?.kind === "city" ? result.searchPlace.label : ctx.locationLabel,
          active: Boolean(area),
          unit: ctx.unit,
        }}
        showRelevance={Boolean(filters.q)}
      />
      {result.searchPlace ? (
        <p className="flex items-start gap-2 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            {result.searchPlace.kind === "city" ? "Showing deals near " : "Deals in "}
            <strong className="font-semibold">{result.searchPlace.label}</strong> first, from your search.
            {area ? (
              <>
                {" "}
                <Link
                  href={`${basePath}${filtersToQuery({ ...filters, scope: "everywhere", page: undefined })}`}
                  className="font-medium whitespace-nowrap text-primary hover:underline"
                >
                  Search everywhere
                </Link>
              </>
            ) : null}
          </span>
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {result.total === 0
          ? "No deals found"
          : `${result.total > 24 ? `${from}–${Math.min(from + result.items.length - 1, result.total)} of ` : ""}${result.total.toLocaleString("en-US")} deal${result.total === 1 ? "" : "s"}${area ? ` · online + local near ${placeName}` : ""}`}
      </p>
      {result.items.length > 0 ? (
        <>
          <DealGrid deals={result.items} now={ctx.now} unit={ctx.unit} surface={surface} />
          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={hrefFor} />
        </>
      ) : (
        <EmptyState
          icon={SearchX}
          title={filters.q ? `No deals match “${filters.q}”` : "No deals match these filters"}
          description={
            area
              ? "Try searching everywhere, or remove a filter."
              : "Try removing a filter or searching for something else."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {area ? (
                <Button asChild variant="outline">
                  <Link href={`${basePath}${filtersToQuery({ ...filters, scope: "everywhere", page: undefined })}`}>
                    Search everywhere
                  </Link>
                </Button>
              ) : null}
              <Button asChild variant="soft">
                <Link href={filters.q ? `/search?q=${encodeURIComponent(filters.q)}` : basePath}>Clear filters</Link>
              </Button>
            </div>
          }
        />
      )}
    </div>
  );
}
