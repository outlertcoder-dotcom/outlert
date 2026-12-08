import { Compass, MapPin } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DealRail, DealRailSkeleton } from "@/components/deals/deal-grid";
import { CategoryChips } from "@/components/home/category-chips";
import { HomeHero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { ShopRail } from "@/components/home/shop-rail";
import { LocationPicker } from "@/components/location/location-picker";
import { EmptyState } from "@/components/states/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { followedDeals, listChannels } from "@/server/modules/channels/public";
import { areaFor, getDiscoveryContext, type DiscoveryContext } from "@/server/modules/deals/context";
import { markSaved, nearbyDeals, recentlyViewed, sectionDeals } from "@/server/modules/deals/queries";
import type { DealCard } from "@/server/modules/deals/types";
import { formatDistance } from "@/lib/geo";
import { forYou, hasSignals } from "@/server/modules/discovery/recommend";

const RAIL = 12;
const MIN_RAIL = 4;
const ENDING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Home. Search-led hero and category chips prerender (cached categories); everything that depends on the visitor
 * (location, session) streams in. Rails never repeat a deal another rail above already shows.
 */
export default function HomePage() {
  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <Suspense fallback={<TopSkeleton />}>
        <Top />
      </Suspense>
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
      <HowItWorks />
    </div>
  );
}

async function Top() {
  const tree = await getCategoryTree();
  const categories = tree.map((c) => ({ slug: c.slug, name: c.name, icon: c.icon }));
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <HomeHero />
      <CategoryChips categories={categories} />
    </div>
  );
}

function TopSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6" role="status" aria-label="Loading">
      <Skeleton className="hidden h-[300px] rounded-2xl sm:block" />
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-32 shrink-0 rounded-full" />
        ))}
      </div>
    </div>
  );
}

/**
 * Takes the first deals not shown yet. A core rail that would be left too short keeps its original list (a repeat
 * beats a missing section); the optional rails (Ending soon, Just added) hide instead.
 */
function distinct(list: DealCard[], seen: Set<string>): DealCard[] {
  const fresh = list.filter((d) => !seen.has(d.id));
  const out = (fresh.length >= MIN_RAIL ? fresh : list).slice(0, RAIL);
  for (const d of out) seen.add(d.id);
  return out;
}

async function PersonalSections() {
  const ctx = await getDiscoveryContext();
  const area = areaFor(ctx);
  const [near, trendingAll, endingAll, discountsAll, latestAll, recent, followed, shops] = await Promise.all([
    ctx.location ? nearbyDeals({ lat: ctx.location.lat, lng: ctx.location.lng, city: ctx.location.city, region: ctx.location.region }, { limit: RAIL }) : Promise.resolve(null),
    sectionDeals("trending", area, RAIL * 2),
    sectionDeals("ending", area, RAIL * 2),
    sectionDeals("discount", area, RAIL * 2),
    sectionDeals("newest", area, RAIL * 2),
    ctx.viewerId ? recentlyViewed(ctx.viewerId, RAIL) : Promise.resolve([]),
    ctx.viewerId ? followedDeals(ctx.viewerId, RAIL) : Promise.resolve([]),
    homeShops(area),
  ]);

  if (trendingAll.length + latestAll.length === 0 && !ctx.location) {
    return <EmptyState icon={Compass} title="No deals yet" description="Deals appear here as soon as sellers publish them." />;
  }

  // Order matters: each rail skips what the rails above it already show.
  const seen = new Set<string>(near?.items.map((d) => d.id) ?? []);
  const trending = distinct(trendingAll, seen);
  const soonest = endingAll.filter((d) => d.expiresAt && new Date(d.expiresAt).getTime() - ctx.now < ENDING_WINDOW_MS);
  // Optional rail: shown only when it has enough deals no rail above already shows.
  const freshSoonest = soonest.filter((d) => !seen.has(d.id));
  const ending = freshSoonest.length >= MIN_RAIL ? distinct(freshSoonest, seen) : [];
  const discounts = distinct(discountsAll, seen);
  const freshLatest = latestAll.filter((d) => !seen.has(d.id));
  const latest = freshLatest.length >= MIN_RAIL ? distinct(freshLatest, seen) : [];
  if (ctx.viewerId) await markSaved([...(near?.items ?? []), ...trending, ...ending, ...discounts, ...latest, ...recent, ...followed], ctx.viewerId);
  const where = area && ctx.locationLabel ? ` near ${ctx.location?.city}` : "";
  const rail = { now: ctx.now, unit: ctx.unit };

  return (
    <>
      <NearYou ctx={ctx} near={near} />
      {ctx.viewerId ? (
        <Suspense fallback={<DealRailSkeleton title="deals picked for you" />}>
          <ForYouRail ctx={ctx} />
        </Suspense>
      ) : null}
      {followed.length > 0 ? <DealRail id="following" title="From channels you follow" href="/dashboard/following" hrefLabel="Following" deals={followed} surface="home.following" {...rail} /> : null}
      {trending.length > 0 ? <DealRail id="trending" title={`Trending${where}`} subtitle="Most viewed and saved in the last few days" href="/trending" deals={trending} surface="home.trending" {...rail} /> : null}
      {ending.length > 0 ? <DealRail id="ending" title="Ending soon" subtitle="Last chance: these end within a week" href="/deals?sort=ending" deals={ending} surface="home.ending" {...rail} /> : null}
      <ShopRail
        id="shops"
        title={shops.near ? "Shops near you" : "Popular shops"}
        subtitle={shops.near ? "Follow a shop to hear about its next deal" : "The most followed shops with live deals"}
        shops={shops.items}
        unit={ctx.unit}
      />
      {discounts.length > 0 ? <DealRail id="discounts" title="Biggest discounts" href="/deals?sort=discount" deals={discounts} surface="home.discount" {...rail} /> : null}
      {latest.length > 0 ? <DealRail id="latest" title="Just added" href="/deals?sort=newest" deals={latest} surface="home.latest" {...rail} /> : null}
      {recent.length > 0 ? <DealRail id="recent" title="Recently viewed" href="/dashboard/history" hrefLabel="History" deals={recent} surface="home.recent" {...rail} /> : null}
    </>
  );
}

/** Shops with live deals, nearest first when we know where the visitor is (popular otherwise, or when few are near). */
async function homeShops(area: ReturnType<typeof areaFor>) {
  const live = (items: Awaited<ReturnType<typeof listChannels>>["items"]) => items.filter((s) => s.activeDealCount > 0).slice(0, RAIL);
  if (area) {
    const near = live((await listChannels({ sort: "near" }, { area, pageSize: RAIL * 2 })).items);
    if (near.length >= MIN_RAIL) return { near: true, items: near };
  }
  const popular = live((await listChannels({ sort: "popular" }, { area, pageSize: RAIL * 2 })).items);
  return { near: false, items: popular.length >= 3 ? popular : [] };
}

async function ForYouRail({ ctx }: { ctx: DiscoveryContext }) {
  if (!ctx.viewerId || !(await hasSignals(ctx.viewerId))) return null;
  const items = await forYou(ctx.viewerId, areaFor(ctx), { limit: RAIL });
  if (items.length < MIN_RAIL) return null;
  await markSaved(items, ctx.viewerId);
  return <DealRail id="for-you" title="Picked for you" subtitle="Based on channels you follow and what you like" href="/for-you" deals={items} now={ctx.now} unit={ctx.unit} surface="home.for_you" />;
}

function NearYou({ ctx, near }: { ctx: DiscoveryContext; near: Awaited<ReturnType<typeof nearbyDeals>> | null }) {
  const pickerState = { label: ctx.locationLabel, source: ctx.location?.source ?? null, everywhere: ctx.everywhere, countryCode: ctx.location?.countryCode ?? null };

  if (!ctx.location || !near) {
    return (
      <section aria-labelledby="near-heading" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-tile px-4 py-3 text-sm">
        <MapPin className="size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="near-heading" className="font-semibold">
            {ctx.everywhere ? "You're browsing deals from everywhere" : "See deals near you"}
          </h2>
          <p className="text-muted-foreground">
            {ctx.everywhere ? "Pick a city to put local shops, restaurants and services first." : "Choose your city or ZIP code and we'll put local shops first."}
          </p>
        </div>
        <LocationPicker state={pickerState} />
      </section>
    );
  }

  const radius = formatDistance(near.radiusMiles, ctx.unit).replace(".0", "");
  if (near.items.length === 0) {
    return (
      <section aria-labelledby="near-heading" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-tile px-4 py-3 text-sm">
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
      deals={near.items}
      now={ctx.now}
      unit={ctx.unit}
      surface="home.near"
    />
  );
}
