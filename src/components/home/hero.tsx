import { Search } from "lucide-react";
import { Suspense } from "react";
import { getLiveCounts } from "@/server/modules/deals/cached";

/**
 * Home hero (tablet and up): one clear job, finding a deal. Search first (the category chips follow right below), and
 * live counts from the database (never invented). Phones skip it: the header already has search and the deals start
 * at the top; the h1 stays for screen readers.
 */
export function HomeHero() {
  return (
    <section aria-labelledby="home-title" className="max-sm:contents sm:rounded-2xl sm:bg-tile sm:px-8 sm:py-9 lg:px-12 lg:py-11">
      <div className="max-sm:contents sm:max-w-2xl">
        <h1 id="home-title" className="sr-only font-bold text-balance sm:not-sr-only sm:block sm:text-[2rem] sm:leading-tight sm:tracking-tight lg:text-display">
          Today&apos;s best deals from shops near you
        </h1>
        <p className="mt-3 hidden text-lg text-muted-foreground sm:block">
          Local shops, restaurants and online stores post real discounts here. You buy straight from them.
        </p>

        <form action="/search" role="search" aria-label="Search deals" className="mt-6 hidden max-w-xl items-center gap-2 rounded-full border bg-card p-1.5 pl-4 shadow-sm transition focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30 sm:flex">
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            name="q"
            type="search"
            required
            maxLength={100}
            placeholder="Search deals, shops or products"
            aria-label="Search deals, shops or products"
            className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <button type="submit" className="h-10 shrink-0 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 active:translate-y-px">
            Search
          </button>
        </form>


        <Suspense fallback={null}>
          <LiveCounts />
        </Suspense>
      </div>
    </section>
  );
}

async function LiveCounts() {
  const { deals, shops } = await getLiveCounts();
  if (deals === 0) return null;
  return (
    <p className="mt-5 hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-deal opacity-60 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-deal" />
      </span>
      <span>
        <strong className="font-semibold text-foreground tabular-nums">{deals.toLocaleString("en-US")}</strong> live {deals === 1 ? "deal" : "deals"} from{" "}
        <strong className="font-semibold text-foreground tabular-nums">{shops.toLocaleString("en-US")}</strong> {shops === 1 ? "shop" : "shops"}
      </span>
    </p>
  );
}
