import { Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChannelCard, ChannelCardSkeleton } from "@/components/channels/channel-card";
import { ChannelDirectoryFilters } from "@/components/channels/channel-directory-filters";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { listChannels } from "@/server/modules/channels/public";
import { areaFor, getDiscoveryContext } from "@/server/modules/deals/context";

export const metadata: Metadata = {
  title: "Channels",
  description: "Local shops, restaurants, service providers and online stores posting deals on Outlert. Follow the ones you like.",
  alternates: { canonical: "/channels" },
};

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

export default function ChannelsPage({ searchParams }: PageProps<"/channels">) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-title">Channels</h1>
          <p className="mt-1 text-sm text-muted-foreground">Follow shops and sellers to hear about their new deals first.</p>
        </div>
        <Button asChild variant="soft">
          <Link href="/business/upgrade">
            <Store aria-hidden /> Start your channel
          </Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <ChannelCardSkeleton key={i} />
            ))}
          </div>
        }
      >
        <Directory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Directory({ searchParams }: { searchParams: PageProps<"/channels">["searchParams"] }) {
  const sp = await searchParams;
  const [ctx, tree] = await Promise.all([getDiscoveryContext(), getCategoryTree()]);
  const q = one(sp.q)?.trim().slice(0, 60) || undefined;
  const category = one(sp.category)?.match(/^[a-z0-9-]{1,60}$/)?.[0];
  const verified = one(sp.verified) === "1";
  const rawSort = one(sp.sort);
  const area = areaFor(ctx, { radius: 100 });
  const sort = rawSort === "popular" || rawSort === "new" || (rawSort === "near" && area) ? rawSort : area ? "near" : "popular";
  const page = Math.max(1, Math.min(200, Number(one(sp.page)) || 1));
  const result = await listChannels({ q, category, sort, verified, page }, { area: sort === "near" ? area : null, viewerId: ctx.viewerId });
  const base = new URLSearchParams(Object.entries({ q, category, sort: rawSort, verified: verified ? "1" : undefined }).filter((e): e is [string, string] => Boolean(e[1])));
  const hrefFor = (p: number) => {
    const u = new URLSearchParams(base);
    if (p > 1) u.set("page", String(p));
    return `/channels${u.size ? `?${u}` : ""}`;
  };
  return (
    <div className="flex flex-col gap-4">
      <ChannelDirectoryFilters q={q} category={category} sort={sort} verified={verified} categories={tree.map((c) => ({ slug: c.slug, name: c.name }))} canSortNear={Boolean(area)} />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {result.total.toLocaleString("en-US")} channel{result.total === 1 ? "" : "s"}
        {sort === "near" && area ? ` within ${area.radiusMiles} mi of ${ctx.location?.city}` : ""}
      </p>
      {result.items.length ? (
        <>
          <ul className={GRID}>
            {result.items.map((c) => (
              <li key={c.id}>
                <ChannelCard channel={c} unit={ctx.unit} />
              </li>
            ))}
          </ul>
          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={hrefFor} />
        </>
      ) : (
        <EmptyState
          icon={Store}
          title="No channels found"
          description={sort === "near" ? "No channels near you match. Try sorting by most followed to see everyone." : "Try a different search or category."}
          action={
            <Button asChild variant="outline">
              <Link href="/channels?sort=popular">See all channels</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
