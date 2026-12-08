import { BadgeCheck, Bell, Compass, MapPin, Store } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { DealRail, DealRailSkeleton, SectionHeader } from "@/components/deals/deal-grid";
import { LocationPicker } from "@/components/location/location-picker";
import { EmptyState } from "@/components/states/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { siteConfig } from "@/config/site";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { areaFor, getDiscoveryContext, type DiscoveryContext } from "@/server/modules/deals/context";
import { followedDeals } from "@/server/modules/channels/public";
import { markSaved, nearbyDeals, recentlyViewed, sectionDeals } from "@/server/modules/deals/queries";
import { formatDistance } from "@/lib/geo";
import { forYou, hasSignals } from "@/server/modules/discovery/recommend";

/**
 * Home. The static hero and category grid prerender; everything that depends on
 * the visitor (location, session) streams in. "Near you" comes first by default.
 */
export default function HomePage() {
  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <Hero />
      <Suspense
        fallback={
          <>
            <DealRailSkeleton title="deals near you" />
            <DealRailSkeleton title="trending deals" />
          </>
        }
      >
        <PersonalSections />
      </Suspense>
      <section aria-labelledby="browse-heading">
        <SectionHeader id="browse-heading" title="Browse by category" href="/categories" hrefLabel="All categories" />
        <Suspense fallback={<CategoryGridSkeleton />}>
          <CategoryGrid />
        </Suspense>
      </section>
    </div>
  );
}

function Hero() {
  return (
    // Phones: no banner (deals start at the top); the heading stays for screen readers.
    <section className="max-sm:contents sm:relative sm:overflow-hidden sm:rounded-xl sm:border sm:bg-gradient-to-br sm:from-[var(--gradient-from)] sm:to-[var(--gradient-to)] sm:px-8 sm:py-7">
      <h1 className="sr-only max-w-2xl leading-tight font-bold tracking-tight text-balance sm:not-sr-only sm:block sm:text-title">{siteConfig.tagline}.</h1>
      <ul className="mt-3 hidden flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground sm:flex">
        <li className="flex items-center gap-1.5">
          <MapPin className="size-4 text-primary" aria-hidden /> Local deals near you, first
        </li>
        <li className="flex items-center gap-1.5">
          <BadgeCheck className="size-4 text-verified" aria-hidden /> Verified businesses
        </li>
        <li className="flex items-center gap-1.5">
          <Store className="size-4 text-primary" aria-hidden /> Buy directly from the seller
        </li>
        <li className="hidden items-center gap-1.5 sm:flex">
          <Bell className="size-4 text-primary" aria-hidden /> Alerts before saved deals end
        </li>
      </ul>
    </section>
  );
}

async function PersonalSections() {
  const ctx = await getDiscoveryContext();
  const area = areaFor(ctx);
  const [trending, discounts, latest, recent, followed] = await Promise.all([
    sectionDeals("trending", area, 12),
    sectionDeals("discount", area, 12),
    sectionDeals("newest", area, 12),
    ctx.viewerId ? recentlyViewed(ctx.viewerId, 12) : Promise.resolve([]),
    ctx.viewerId ? followedDeals(ctx.viewerId, 12) : Promise.resolve([]),
  ]);
  if (ctx.viewerId) await markSaved([...trending, ...discounts, ...latest, ...recent], ctx.viewerId);
  const where = area && ctx.locationLabel ? ` near ${ctx.location?.city}` : "";

  if (trending.length + latest.length === 0 && !ctx.location) {
    return <EmptyState icon={Compass} title="No deals yet" description="Deals appear here as soon as sellers publish them." />;
  }

  return (
    <>
      <NearYou ctx={ctx} />
      {ctx.viewerId ? (
        <Suspense fallback={<DealRailSkeleton title="deals picked for you" />}>
          <ForYouRail ctx={ctx} />
        </Suspense>
      ) : null}
      {followed.length > 0 ? <DealRail id="following" title="From channels you follow" href="/dashboard/following" hrefLabel="Following" deals={followed} now={ctx.now} unit={ctx.unit} surface="home.following" /> : null}
      {trending.length > 0 ? <DealRail id="trending" title={`Trending${where}`} subtitle="Most viewed and saved in the last few days" href="/trending" deals={trending} now={ctx.now} unit={ctx.unit} surface="home.trending" /> : null}
      {discounts.length > 0 ? <DealRail id="discounts" title="Biggest discounts" href="/deals?sort=discount" deals={discounts} now={ctx.now} unit={ctx.unit} surface="home.discount" /> : null}
      {latest.length > 0 ? <DealRail id="latest" title="Just added" href="/deals?sort=newest" deals={latest} now={ctx.now} unit={ctx.unit} surface="home.latest" /> : null}
      {recent.length > 0 ? <DealRail id="recent" title="Recently viewed" href="/dashboard/history" hrefLabel="History" deals={recent} now={ctx.now} unit={ctx.unit} surface="home.recent" /> : null}
    </>
  );
}

async function ForYouRail({ ctx }: { ctx: DiscoveryContext }) {
  if (!ctx.viewerId || !(await hasSignals(ctx.viewerId))) return null;
  const items = await forYou(ctx.viewerId, areaFor(ctx), { limit: 12 });
  if (items.length < 4) return null;
  await markSaved(items, ctx.viewerId);
  return <DealRail id="for-you" title="Picked for you" subtitle="Based on channels you follow and what you like" href="/for-you" deals={items} now={ctx.now} unit={ctx.unit} surface="home.for_you" />;
}

async function NearYou({ ctx }: { ctx: DiscoveryContext }) {
  const pickerState = { label: ctx.locationLabel, source: ctx.location?.source ?? null, everywhere: ctx.everywhere, countryCode: ctx.location?.countryCode ?? null };

  if (!ctx.location) {
    return (
      <section aria-labelledby="near-heading" className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="near-heading" className="font-semibold">
            {ctx.everywhere ? "You're browsing deals from everywhere" : "See deals near you"}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {ctx.everywhere ? "Pick a city to put local shops, restaurants and services first." : "Choose your city or ZIP code and we'll put local shops, restaurants and services first."}
          </p>
        </div>
        <LocationPicker state={pickerState} />
      </section>
    );
  }

  const { items, radiusMiles } = await nearbyDeals({ lat: ctx.location.lat, lng: ctx.location.lng, city: ctx.location.city, region: ctx.location.region }, { limit: 12 });
  if (ctx.viewerId) await markSaved(items, ctx.viewerId);
  const radius = formatDistance(radiusMiles, ctx.unit).replace(".0", "");
  if (items.length === 0) {
    return (
      <section aria-labelledby="near-heading" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
        <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1">
          <span id="near-heading" className="font-medium">No local deals near {ctx.location.city} yet.</span>{" "}
          <span className="text-muted-foreground">Showing deals from everywhere (we looked within {radius}).</span>
        </p>
        <LocationPicker state={pickerState} compact />
      </section>
    );
  }
  return (
    <DealRail
      id="near"
      title={`Near ${ctx.locationLabel}`}
      subtitle={
        <span>
          Local deals within {radius}, closest first ·{" "}
          <Link href="/deals?how=local&sort=newest" className="font-medium text-primary hover:underline">
            all local deals
          </Link>
        </span>
      }
      action={<span className="hidden sm:block"><LocationPicker state={pickerState} compact /></span>}
      deals={items}
      now={ctx.now}
      unit={ctx.unit}
      surface="home.near"
    />
  );
}

async function CategoryGrid() {
  const tree = await getCategoryTree();
  if (tree.length === 0) return <EmptyState title="No categories yet" description="Run the database seed to create the category tree." />;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {tree.map((c) => (
        <li key={c.id}>
          <Link
            href={`/categories/${c.slug}`}
            className="group flex h-full items-center gap-3 rounded-lg border bg-card p-3.5 shadow-xs transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-soft-foreground">
              <CategoryIcon icon={c.icon} className="size-5" />
            </span>
            <span className="min-w-0 leading-tight font-medium">{c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CategoryGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" role="status" aria-label="Loading categories">
      {Array.from({ length: 10 }, (_, i) => (
        <Skeleton key={i} className="h-[68px] rounded-lg" />
      ))}
    </div>
  );
}
