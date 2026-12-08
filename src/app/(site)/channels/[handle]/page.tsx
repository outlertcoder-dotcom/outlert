import { BadgeCheck, CalendarDays, ExternalLink, Globe, MapPin, Navigation, PackageOpen, Store, Tag, User } from "lucide-react";
import type { Metadata } from "next";
import { FallbackImage } from "@/components/ui/fallback-image";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { ChannelFollow } from "@/components/channels/channel-follow";
import { LikeButton } from "@/components/channels/like-button";
import { ContactSeller, ShareButton } from "@/components/deals/deal-actions";
import { ReportButton } from "@/components/trust/report-button";
import { TrustPanel } from "@/components/trust/trust-panel";
import { trustSignals } from "@/server/modules/trust/signals";
import { DealGrid, DealGridSkeleton, SectionHeader } from "@/components/deals/deal-grid";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/cn";
import { countryName, distanceMiles, formatDistance, formatPlace, tidyPlaceName } from "@/lib/geo";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/validation/channel";
import { getViewer } from "@/server/auth/guards";
import { channelDeals, featuredDeals, getPublicChannel, isChannelOwner, isFollowing, isLiked, isRedirect, type ChannelDealsTab, type PublicChannel } from "@/server/modules/channels/public";
import { recordChannelView } from "@/server/modules/analytics/events";
import { getDiscoveryContext } from "@/server/modules/deals/context";
import { ChannelDescription } from "@/components/channels/channel-description";
import { LinkifiedText } from "@/components/ui/linkified-text";

const TABS = [
  { id: "deals", label: "Deals" },
  { id: "ended", label: "Ended" },
  { id: "about", label: "About" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export async function generateStaticParams() {
  return [{ handle: "__none__" }];
}

async function load(handle: string) {
  const c = await getPublicChannel(handle);
  if (isRedirect(c)) permanentRedirect(`/channels/${c.redirectTo}`);
  return c;
}

export async function generateMetadata({ params }: PageProps<"/channels/[handle]">): Promise<Metadata> {
  const c = await getPublicChannel((await params).handle);
  if (!c || isRedirect(c)) return { title: "Channel not found", robots: { index: false } };
  const where = c.location ? ` in ${formatPlace(c.location)}` : "";
  const description = c.description?.replace(/\s+/g, " ").slice(0, 155) ?? `${c.activeDealCount} current deals from ${c.name}${where} on ${siteConfig.name}.`;
  return {
    title: `${c.name} (@${c.handle})`,
    description,
    alternates: { canonical: `/channels/${c.handle}` },
    // Channels with nothing published yet are thin pages: keep them out of search until they post.
    robots: c.totalDealCount === 0 ? { index: false, follow: true } : undefined,
    openGraph: { title: c.name, description, url: `/channels/${c.handle}`, type: "profile" },
    twitter: { card: "summary_large_image" },
  };
}

export default async function ChannelPage({ params, searchParams }: PageProps<"/channels/[handle]">) {
  const { handle } = await params;
  const channel = await load(handle);
  if (!channel) notFound();
  if (handle !== channel.handle) permanentRedirect(`/channels/${channel.handle}`);

  return (
    <div className="flex flex-col gap-6">
      <JsonLd c={channel} />
      <header className="overflow-hidden rounded-xl border bg-card">
        <div className="relative aspect-[3/1] bg-gradient-to-r from-[var(--gradient-from)] to-[var(--gradient-to)] sm:aspect-[5/1] xl:aspect-[6/1]">
          {channel.coverUrl ? <FallbackImage src={channel.coverUrl} alt="" fill priority sizes="(min-width:1280px) 1200px, 100vw" className="object-cover" fallback={null} /> : null}
        </div>
        <div className="flex flex-col gap-4 px-4 pb-5 sm:flex-row sm:items-end sm:px-6">
          <ChannelAvatar name={channel.name} url={channel.avatarUrl} size="xl" ring className="-mt-12 sm:-mt-16" />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 text-2xl font-bold tracking-tight sm:text-title">
              <span className="truncate">{channel.name}</span>
              {channel.verified ? <BadgeCheck className="size-6 shrink-0 text-verified" aria-label="Verified business" /> : null}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>@{channel.handle}</span>
              <span aria-hidden>·</span>
              <span>{channel.kind === "BUSINESS" ? "Business" : "Individual seller"}</span>
              {channel.category ? (
                <>
                  <span aria-hidden>·</span>
                  <Link href={`/categories/${channel.category.slug}`} className="hover:text-foreground hover:underline">
                    {channel.category.name}
                  </Link>
                </>
              ) : null}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {channel.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" aria-hidden />
                  {formatPlace(channel.location)}
                  <Suspense fallback={null}>
                    <Distance coords={channel.coords} />
                  </Suspense>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Globe className="size-3.5" aria-hidden /> Online
                </span>
              )}
              <span aria-hidden>·</span>
              <span>
                <strong className="font-semibold text-foreground tabular-nums">{channel.activeDealCount}</strong> active deal{channel.activeDealCount === 1 ? "" : "s"}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Suspense fallback={<span className="h-10 w-40 animate-pulse rounded-lg bg-muted" />}>
              <FollowArea channel={channel} />
            </Suspense>
            <ShareButton title={channel.name} url={`/channels/${channel.handle}`} />
            <Suspense fallback={null}>
              <ChannelReport channelId={channel.id} handle={channel.handle} />
            </Suspense>
          </div>
        </div>
        {channel.description ? (
          <div className="border-t px-4 py-3 sm:px-6">
            <ChannelDescription text={channel.description} name={channel.name} moreHref={`/channels/${channel.handle}?tab=about`} />
          </div>
        ) : null}
      </header>

      <Suspense fallback={<TabsNav handle={channel.handle} active="deals" />}>
        <TabsFromParams handle={channel.handle} searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={<DealGridSkeleton count={8} />}>
        <TabContent channel={channel} searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <ChannelViewRecorder channelId={channel.id} />
      </Suspense>
    </div>
  );
}

/** Counts a channel page view after the response is sent (bots and the owner excluded). */
async function ChannelViewRecorder({ channelId }: { channelId: string }) {
  const [viewer, h] = await Promise.all([getViewer(), headers()]);
  const snapshot = new Headers(h);
  after(() => recordChannelView(channelId, viewer?.id ?? null, snapshot));
  return null;
}

async function ChannelReport({ channelId, handle }: { channelId: string; handle: string }) {
  const viewer = await getViewer();
  if (viewer && (await isChannelOwner(viewer.id, channelId))) return null;
  return <ReportButton target={{ channelId }} signedIn={Boolean(viewer)} returnTo={`/channels/${handle}`} />;
}

async function FollowArea({ channel }: { channel: PublicChannel }) {
  const viewer = await getViewer();
  const own = viewer ? await isChannelOwner(viewer.id, channel.id) : false;
  if (own) {
    return (
      <>
        <span className="text-sm text-muted-foreground">
          <strong className="font-semibold text-foreground tabular-nums">{channel.followerCount.toLocaleString("en-US")}</strong> followers
        </span>
        <LikeButton channelId={channel.id} channelName={channel.name} initialLiked={false} initialCount={channel.likeCount} readOnly />
        <Button asChild variant="outline">
          <Link href="/business/channel-settings">Edit channel</Link>
        </Button>
      </>
    );
  }
  const [following, liked] = viewer
    ? await Promise.all([isFollowing(viewer.id, channel.id), isLiked(viewer.id, channel.id)])
    : [false, false];
  return (
    <>
      <ChannelFollow channelId={channel.id} channelName={channel.name} initialFollowing={following} initialCount={channel.followerCount} />
      <LikeButton channelId={channel.id} channelName={channel.name} initialLiked={liked} initialCount={channel.likeCount} />
    </>
  );
}

async function Distance({ coords }: { coords: { lat: number; lng: number } | null }) {
  if (!coords) return null;
  const ctx = await getDiscoveryContext();
  if (!ctx.location) return null;
  return <span> · {formatDistance(distanceMiles(ctx.location, coords), ctx.unit)} away</span>;
}

function tabOf(v: string | string[] | undefined): TabId {
  const t = Array.isArray(v) ? v[0] : v;
  return t === "ended" || t === "about" ? t : "deals";
}

async function TabsFromParams({ handle, searchParams }: { handle: string; searchParams: PageProps<"/channels/[handle]">["searchParams"] }) {
  return <TabsNav handle={handle} active={tabOf((await searchParams).tab)} />;
}

function TabsNav({ handle, active }: { handle: string; active: TabId }) {
  return (
    <nav aria-label="Channel sections" className="-mb-2 border-b">
      <ul className="flex gap-1">
        {TABS.map((t) => (
          <li key={t.id}>
            <Link
              href={t.id === "deals" ? `/channels/${handle}` : `/channels/${handle}?tab=${t.id}`}
              aria-current={active === t.id ? "page" : undefined}
              scroll={false}
              className={cn("-mb-px inline-flex h-11 items-center border-b-2 px-4 text-sm font-medium transition-colors", active === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function TabContent({ channel, searchParams }: { channel: PublicChannel; searchParams: PageProps<"/channels/[handle]">["searchParams"] }) {
  const sp = await searchParams;
  const tab = tabOf(sp.tab);
  if (tab === "about") return <About channel={channel} />;
  const page = Math.max(1, Math.min(200, Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1));
  const ctx = await getDiscoveryContext();
  const dealsTab: ChannelDealsTab = tab === "ended" ? "ended" : "active";
  const [result, featured] = await Promise.all([
    channelDeals(channel.id, dealsTab, { page, viewerId: ctx.viewerId, origin: ctx.location }),
    dealsTab === "active" && page === 1 && channel.activeDealCount >= 6 ? featuredDeals(channel.id, 4, ctx.viewerId) : Promise.resolve([]),
  ]);
  const base = `/channels/${channel.handle}${dealsTab === "ended" ? "?tab=ended" : ""}`;
  const hrefFor = (p: number) => (p === 1 ? base : `${base}${base.includes("?") ? "&" : "?"}page=${p}`);

  if (result.total === 0) {
    return dealsTab === "active" ? (
      <EmptyState icon={PackageOpen} title={`${channel.name} has no live deals right now`} description="Follow this channel to hear about their next deal." />
    ) : (
      <EmptyState icon={Tag} title="No ended deals" description="Deals that have finished in the last 6 months show here." />
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {featured.length >= 4 ? (
        <section aria-labelledby="featured">
          <SectionHeader id="featured" title="Featured" subtitle="Most popular right now" />
          <DealGrid deals={featured} now={ctx.now} unit={ctx.unit} surface="channel.featured" />
        </section>
      ) : null}
      <section aria-labelledby="all-deals">
        <SectionHeader id="all-deals" title={dealsTab === "ended" ? "Ended deals" : featured.length >= 4 ? "All deals" : "Deals"} subtitle={`${result.total} ${dealsTab === "ended" ? "ended" : "live"}`} />
        <DealGrid deals={result.items} now={ctx.now} unit={ctx.unit} surface={dealsTab === "ended" ? "channel.ended" : "channel"} />
        <Pagination page={result.page} pageCount={result.pageCount} hrefFor={hrefFor} />
      </section>
    </div>
  );
}

async function ChannelTrust({ channelId, name }: { channelId: string; name: string }) {
  const s = await trustSignals(channelId);
  return s ? <TrustPanel s={s} name={name} /> : null;
}

function About({ channel }: { channel: PublicChannel }) {
  const since = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date(channel.createdAt));
  const socials = Object.entries(channel.social) as [SocialPlatform, string][];
  const loc = channel.location;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section aria-labelledby="about-h" className="flex flex-col gap-3">
        <h2 id="about-h" className="text-lg font-semibold">
          About
        </h2>
        {channel.description ? (
          <p className="text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
            <LinkifiedText text={channel.description} />
          </p>
        ) : (
          <p className="text-muted-foreground">This channel hasn&apos;t added a description yet.</p>
        )}
        {socials.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Social profiles">
            {socials.map(([p, url]) => (
              <li key={p}>
                <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium hover:bg-accent">
                  {SOCIAL_PLATFORMS[p].label} <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
          <Suspense fallback={null}>
            <ChannelTrust channelId={channel.id} name={channel.name} />
          </Suspense>
        </div>
      </section>
      <aside className="flex flex-col gap-4 rounded-xl border bg-card p-5" aria-label="Business information">
        <dl className="grid gap-3 text-sm">
          <Info icon={channel.kind === "BUSINESS" ? Store : User} label="Type" value={channel.kind === "BUSINESS" ? "Business" : "Individual seller"} />
          {channel.category ? <Info icon={() => <CategoryIcon icon={channel.category?.icon ?? null} className="size-4" />} label="Category" value={channel.category.name} /> : null}
          <Info icon={CalendarDays} label="Joined" value={since} />
          <Info icon={BadgeCheck} label="Verification" value={channel.verified ? "Verified business" : "Not verified yet"} />
          {loc ? (
            <Info
              icon={MapPin}
              label="Location"
              value={
                <address className="not-italic">
                  {loc.line1 ? (
                    <>
                      {loc.line1}
                      <br />
                    </>
                  ) : null}
                  {[tidyPlaceName(loc.city), loc.region, loc.postalCode].filter(Boolean).join(", ")}
                  <br />
                  {countryName(loc.countryCode)}
                </address>
              }
            />
          ) : (
            <Info icon={Globe} label="Location" value="Online only" />
          )}
          {channel.websiteUrl ? (
            <Info
              icon={Globe}
              label="Website"
              value={
                <a href={channel.websiteUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary hover:underline">
                  {new URL(channel.websiteUrl).hostname.replace(/^www\./, "")}
                </a>
              }
            />
          ) : null}
        </dl>
        {loc?.line1 ? (
          <Button asChild variant="outline">
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([loc.line1, loc.city, loc.region, loc.postalCode].filter(Boolean).join(", "))}`} target="_blank" rel="noopener noreferrer nofollow">
              <Navigation aria-hidden /> Open in Maps
            </a>
          </Button>
        ) : null}
        {channel.hasContact ? <ContactSeller handle={channel.handle} title={channel.name} size="default" /> : null}
        <p className="text-xs text-muted-foreground">
          {siteConfig.name} doesn&apos;t take payments. You buy directly from {channel.name}.{!channel.verified ? " This seller hasn't verified a business registration with us." : ""}
        </p>
      </aside>
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode }) {
  return (
    <div className="pl-7">
      <dt className="relative text-xs text-muted-foreground">
        <Icon className="absolute top-2 -left-7 size-4 text-muted-foreground" aria-hidden />
        {label}
      </dt>
      <dd className="min-w-0 font-medium">{value}</dd>
    </div>
  );
}

function JsonLd({ c }: { c: PublicChannel }) {
  const url = `${siteConfig.url}/channels/${c.handle}`;
  const isLocal = c.kind === "BUSINESS" && c.location?.line1;
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": isLocal ? "LocalBusiness" : c.kind === "BUSINESS" ? "Organization" : "Person",
    name: c.name,
    url,
    ...(c.description ? { description: c.description.slice(0, 500) } : {}),
    ...(c.avatarUrl ? { image: c.avatarUrl } : {}),
    sameAs: [c.websiteUrl, ...Object.values(c.social)].filter(Boolean),
    ...(isLocal && c.location
      ? { address: { "@type": "PostalAddress", streetAddress: c.location.line1, addressLocality: c.location.city, addressRegion: c.location.region, postalCode: c.location.postalCode, addressCountry: c.location.countryCode } }
      : {}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
