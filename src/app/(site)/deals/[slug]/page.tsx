import {
  AlertTriangle,
  BadgeCheck,
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  Info,
  MapPin,
  Navigation,
  Store,
} from "lucide-react";
import type { Metadata } from "next";
import { FallbackImage } from "@/components/ui/fallback-image";
import { StickyDealBar, type StickyAction } from "@/components/deals/sticky-deal-bar";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { ContactSeller, CouponCode, ShareButton } from "@/components/deals/deal-actions";
import { DealReviews, DealReviewsSkeleton, ReviewSummaryLink } from "@/components/reviews/deal-reviews";
import { ReportButton } from "@/components/trust/report-button";
import { TrustPanel } from "@/components/trust/trust-panel";
import { trustSignals } from "@/server/modules/trust/signals";
import { AddToCollection } from "@/components/collections/add-to-collection";
import { DealRail, DealRailSkeleton } from "@/components/deals/deal-grid";
import { DealDescription } from "@/components/deals/deal-description";
import { DealImage } from "@/components/deals/deal-image";
import { DiscountBadge } from "@/components/deals/discount-badge";
import { Expiry } from "@/components/deals/expiry";
import { offerParts } from "@/components/deals/offer";
import { SaveButton } from "@/components/deals/save-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { countryName, distanceMiles, formatDistance, formatPlace, tidyPlaceName } from "@/lib/geo";
import { dealPathSegment, parseDealPathSegment } from "@/lib/slug";
import { getViewer } from "@/server/auth/guards";
import { getDealForPage } from "@/server/modules/deals/cached";
import { areaFor, getDiscoveryContext } from "@/server/modules/deals/context";
import { isSaved, recordDealView } from "@/server/modules/deals/engagement";
import { markSaved, moreFromChannel, similarDeals } from "@/server/modules/deals/queries";
import type { DealDetail } from "@/server/modules/deals/types";

type Deal = DealDetail & { slug: string; renderedAt: number };

/** Deals render on first request and are then cached (see getDealForPage). */
export async function generateStaticParams() {
  return [{ slug: "__none__" }];
}

async function load(segment: string) {
  const shortId = parseDealPathSegment(segment);
  return shortId ? getDealForPage(shortId) : null;
}

export async function generateMetadata({ params }: PageProps<"/deals/[slug]">): Promise<Metadata> {
  const deal = await load((await params).slug);
  if (!deal) return { title: "Deal not found", robots: { index: false } };
  const o = offerParts(deal);
  const lead = [o.price, o.was ? `(was ${o.was})` : null, o.label].filter(Boolean).join(" ");
  const where = deal.location ? ` in ${formatPlace(deal.location)}` : "";
  const description = `${lead ? `${lead} · ` : ""}${deal.channel.name}${where}. ${deal.description.replace(/\s+/g, " ").slice(0, 120)}`;
  const url = `/deals/${dealPathSegment(deal.slug, deal.shortId)}`;
  return {
    title: deal.title,
    description,
    alternates: { canonical: url },
    // Expired deals stay reachable (so links don't break) but drop out of search engines.
    robots: deal.expired ? { index: false, follow: true } : undefined,
    // The share image comes from ./opengraph-image.tsx (photo + price + seller).
    openGraph: { title: deal.title, description, url, type: "website" },
    twitter: { card: "summary_large_image" },
  };
}

export default async function DealPage({ params }: PageProps<"/deals/[slug]">) {
  const segment = (await params).slug;
  const deal = await load(segment);
  if (!deal) notFound();
  const canonical = dealPathSegment(deal.slug, deal.shortId);
  if (segment !== canonical) permanentRedirect(`/deals/${canonical}`);

  const o = offerParts(deal);
  const sticky = stickyAction(deal);
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 sm:gap-10">
      <JsonLd deal={deal} />

      <div className="flex flex-col gap-4">
        <Breadcrumbs deal={deal} />
        {deal.expired ? (
          <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            <div>
              <p className="font-semibold">This deal has ended</p>
              <p className="text-sm text-muted-foreground">
                It&apos;s kept here so links keep working. Similar deals are below.
              </p>
            </div>
          </div>
        ) : null}

        {/* Phones: seller card + photo → buy box → description → seller trust → reviews. Desktop: seller card, photo, description and reviews on the
            left; buy box and seller trust on the right. The two columns use display:contents on phones to allow that order. */}
        <div className="grid items-start gap-y-8 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-x-12">
          <div className="contents xl:col-start-1 xl:row-start-1 xl:flex xl:min-w-0 xl:flex-col xl:gap-10">
            <div className="order-1 flex flex-col gap-4">
              <ChannelCard deal={deal} />
              <Gallery deal={deal} />
            </div>

            <section aria-labelledby="about-heading" className="order-3 flex min-w-0 flex-col gap-3">
              <h2 id="about-heading" className="text-lg font-bold tracking-tight">
                About this deal
              </h2>
              <DealDescription text={deal.description} />
              {deal.terms || (deal.address && (deal.address.line1 || deal.address.postalCode)) ? (
                <dl className="mt-3 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
                  {deal.terms ? (
                    <div className="bg-background p-4">
                      <dt className="text-sm font-semibold">Terms</dt>
                      <dd className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{deal.terms}</dd>
                    </div>
                  ) : null}
                  {deal.address && (deal.address.line1 || deal.address.postalCode) ? (
                    <div className="bg-background p-4">
                      <dt className="text-sm font-semibold">Where</dt>
                      <dd>
                        <address className="mt-1 text-sm text-muted-foreground not-italic">
                          {deal.address.line1 ? (
                            <>
                              {deal.address.line1}
                              <br />
                            </>
                          ) : null}
                          {[tidyPlaceName(deal.address.city), deal.address.region, deal.address.postalCode]
                            .filter(Boolean)
                            .join(", ")}
                          <br />
                          {countryName(deal.address.countryCode)}
                        </address>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </section>

            <div className="order-5 min-w-0">
              <Suspense fallback={<DealReviewsSkeleton />}>
                <DealReviews dealId={deal.id} path={`/deals/${dealPathSegment(deal.slug, deal.shortId)}`} />
              </Suspense>
            </div>
          </div>

          <div className="contents xl:col-start-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-6">
            <div className="order-2 flex flex-col gap-4">
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2 empty:hidden">
                  {deal.isOnline ? null : deal.redemptionMethod === "IN_STORE" ? (
                    <Badge variant="muted">
                      <Store aria-hidden /> In store
                    </Badge>
                  ) : (
                    <Badge variant="muted">Contact seller</Badge>
                  )}
                  {deal.availability === "LIMITED" ? <Badge variant="warning">Limited stock</Badge> : null}
                  {deal.availability === "SOLD_OUT" ? <Badge variant="destructive">Sold out</Badge> : null}
                  {deal.redemptionMethod === "AFFILIATE_LINK" ? (
                    <Badge variant="outline">
                      <Link href="/affiliate-disclosure" className="hover:underline">
                        Affiliate link
                      </Link>
                    </Badge>
                  ) : null}
                </div>

                <h1 className="text-lg leading-snug font-semibold sm:text-xl">{deal.title}</h1>
                {deal.itemName && deal.itemName !== deal.title ? (
                  <p className="-mt-1 text-sm text-muted-foreground">{deal.itemName}</p>
                ) : null}
                <Suspense fallback={null}>
                  <ReviewSummaryLink dealId={deal.id} />
                </Suspense>
              </div>

              <div className="flex flex-col gap-1.5 border-y py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  {o.off ? <DiscountBadge>{o.off}</DiscountBadge> : null}
                  {o.price ? (
                    <span className="font-display text-[1.75rem] leading-none font-bold tracking-tight tabular-nums">
                      {o.price}
                    </span>
                  ) : null}
                  {!o.price && o.label ? (
                    <span className="font-display text-xl font-bold text-deal">{o.label}</span>
                  ) : null}
                </div>
                {o.was ? (
                  <p className="text-sm text-muted-foreground tabular-nums">
                    List price: <s>{o.was}</s>
                  </p>
                ) : null}
                {o.price && o.label ? <p className="text-sm font-medium text-deal">{o.label}</p> : null}
                <p className="text-xs text-muted-foreground">Price set by the seller.</p>
              </div>

              <dl className="grid gap-2.5 text-sm">
                <div className="flex items-start gap-2.5">
                  <dt className="sr-only">Ends</dt>
                  <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <dd>
                    {deal.expiresAt ? (
                      <Expiry expiresAt={deal.expiresAt} serverNow={deal.renderedAt} long icon={false} />
                    ) : (
                      <span className="text-muted-foreground">No end date</span>
                    )}
                  </dd>
                </div>
                {deal.location ? (
                  <div className="flex items-start gap-2.5">
                    <dt className="sr-only">Where</dt>
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <dd>
                      {formatPlace(deal.location)}
                      <Suspense fallback={null}>
                        <DistanceFromViewer coords={deal.coords} />
                      </Suspense>
                    </dd>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5">
                    <dt className="sr-only">Where</dt>
                    <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <dd>Online deal</dd>
                  </div>
                )}
              </dl>

              <CtaPanel deal={deal} />
            </div>

            <div className="order-4 flex flex-col gap-4">
              <aside className="flex flex-col gap-3 rounded-2xl bg-tile p-5 text-sm text-muted-foreground">
                <Suspense fallback={null}>
                  <SellerTrust channelId={deal.channelId} name={deal.channel.name} />
                </Suspense>
                <p className="flex items-start gap-2 border-t pt-3">
                  <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span>
                    {siteConfig.name} doesn&apos;t sell anything or take payments. You buy directly from{" "}
                    <strong className="text-foreground">{deal.channel.name}</strong>, so check the price and terms with
                    them before you pay. Never pay by gift card or wire transfer to someone you haven&apos;t met.
                  </span>
                </p>
              </aside>
            </div>
          </div>
        </div>
      </div>

      <Suspense fallback={<DealRailSkeleton title="similar deals" />}>
        <Related deal={deal} />
      </Suspense>
      <Suspense fallback={null}>
        <ViewRecorder dealId={deal.id} channelId={deal.channelId} />
      </Suspense>
      {sticky ? (
        <>
          <StickyDealBar price={o.price ?? null} was={o.was ?? null} label={o.label ?? null} action={sticky} />
          <div aria-hidden className="h-16 xl:hidden" />
        </>
      ) : null}
    </div>
  );
}

/** The main action for the phone/tablet sticky bar (null when there is nothing to do). */
function stickyAction(deal: Deal): StickyAction | null {
  if (deal.expired || deal.availability === "SOLD_OUT") return null;
  if (deal.isOnline && deal.hasOutboundLink) {
    return {
      kind: "link",
      href: `/go/${deal.shortId}?s=deal_bar`,
      rel: deal.redemptionMethod === "AFFILIATE_LINK" ? "sponsored nofollow noopener" : "nofollow noopener",
      label: "Get deal",
      icon: "external",
    };
  }
  if (deal.redemptionMethod === "IN_STORE" && deal.address) {
    return {
      kind: "link",
      href: `/go/${deal.shortId}?to=directions&s=deal_bar`,
      rel: "nofollow noopener",
      label: "Directions",
      icon: "directions",
    };
  }
  if (deal.hasContact && (deal.redemptionMethod === "CONTACT_SELLER" || deal.redemptionMethod === "IN_STORE")) {
    return { kind: "panel", label: "Contact seller" };
  }
  return null;
}

function Breadcrumbs({ deal }: { deal: Deal }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        <li>
          <Link href="/deals" className="hover:text-foreground hover:underline">
            Deals
          </Link>
        </li>
        {deal.categoryParent ? (
          <>
            <ChevronRight className="size-4" aria-hidden />
            <li>
              <Link href={`/categories/${deal.categoryParent.slug}`} className="hover:text-foreground hover:underline">
                {deal.categoryParent.name}
              </Link>
            </li>
          </>
        ) : null}
        <ChevronRight className="size-4" aria-hidden />
        <li>
          <Link href={`/categories/${deal.category.slug}`} className="hover:text-foreground hover:underline">
            {deal.category.name}
          </Link>
        </li>
      </ol>
    </nav>
  );
}

function Gallery({ deal }: { deal: Deal }) {
  const [first, ...rest] = deal.images;
  return (
    <div className="flex flex-col gap-2">
      <div
        className={`relative -mx-4 overflow-hidden bg-tile sm:mx-0 sm:rounded-2xl ${first ? "aspect-square sm:aspect-[16/10] xl:aspect-[4/3]" : "aspect-[2/1] sm:aspect-[3/1] xl:aspect-[2/1]"}`}
      >
        <DealImage
          image={first ?? null}
          icon={deal.category.icon}
          title={deal.title}
          sizes="(min-width:1024px) 55vw, 100vw"
          fit="contain"
          priority
        />
      </div>
      {rest.length > 0 ? (
        <ul className="grid grid-cols-5 gap-2" aria-label="More photos">
          {rest.slice(0, 5).map((img) => (
            <li key={img.url} className="relative aspect-square overflow-hidden rounded-lg bg-tile">
              <DealImage image={img} icon={null} title={img.alt} sizes="12vw" fit="contain" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CtaPanel({ deal }: { deal: Deal }) {
  const url = `/deals/${dealPathSegment(deal.slug, deal.shortId)}`;
  const disabled = deal.expired || deal.availability === "SOLD_OUT";
  return (
    <div id="get-deal" className="flex scroll-mt-24 flex-col gap-3">
      {deal.couponCode && !disabled ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Use this code at checkout</span>
          <CouponCode dealId={deal.id} code={deal.couponCode} />
        </div>
      ) : null}

      {disabled ? (
        <Button disabled className="w-full">
          {deal.expired ? "Deal ended" : "Sold out"}
        </Button>
      ) : deal.isOnline && deal.hasOutboundLink ? (
        <>
          <Button asChild className="w-full">
            <a
              href={`/go/${deal.shortId}?s=deal`}
              target="_blank"
              rel={deal.redemptionMethod === "AFFILIATE_LINK" ? "sponsored nofollow noopener" : "nofollow noopener"}
            >
              Get deal <ExternalLink aria-hidden />
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">
            Opens the seller&apos;s site in a new tab.
            {deal.redemptionMethod === "AFFILIATE_LINK" ? (
              <>
                {" "}
                The poster may earn a commission.{" "}
                <Link href="/affiliate-disclosure" className="underline">
                  Learn more
                </Link>
              </>
            ) : null}
          </p>
        </>
      ) : deal.redemptionMethod === "CONTACT_SELLER" && deal.hasContact ? (
        <ContactSeller dealId={deal.id} title={deal.title} size="default" />
      ) : deal.redemptionMethod === "IN_STORE" ? (
        <>
          {deal.address ? (
            <Button asChild className="w-full">
              <a href={`/go/${deal.shortId}?to=directions&s=deal`} target="_blank" rel="nofollow noopener">
                <Navigation aria-hidden /> Get directions
              </a>
            </Button>
          ) : null}
          <p className="text-xs text-muted-foreground">Show this page at the counter to get the deal.</p>
          {deal.hasContact ? (
            <ContactSeller
              dealId={deal.id}
              title={deal.title}
              size="default"
              variant={deal.address ? "outline" : "default"}
            />
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Contact the seller through their channel to get this deal.</p>
      )}

      <div className="grid grid-cols-3 gap-2 [&_button]:w-full [&_button]:px-2 [&>*>a]:w-full [&>*>a]:px-2">
        <Suspense fallback={<SaveButton dealId={deal.id} variant="full" className="w-full justify-center" />}>
          <SavedState dealId={deal.id} />
        </Suspense>
        <div>
          <ShareButton dealId={deal.id} title={deal.title} url={url} />
        </div>
        <Suspense fallback={<span className="h-10 rounded-lg border" />}>
          <CollectionSlot dealId={deal.id} path={url.startsWith("http") ? new URL(url).pathname : url} />
        </Suspense>
      </div>
      <div className="flex justify-center">
        <Suspense fallback={null}>
          <ReportSlot dealId={deal.id} path={url.startsWith("http") ? new URL(url).pathname : url} />
        </Suspense>
      </div>
    </div>
  );
}

async function CollectionSlot({ dealId, path }: { dealId: string; path: string }) {
  const viewer = await getViewer();
  return (
    <AddToCollection
      dealId={dealId}
      signedIn={Boolean(viewer)}
      returnTo={path}
      label="Collect"
      className="w-full justify-center"
    />
  );
}

async function ReportSlot({ dealId, path }: { dealId: string; path: string }) {
  const viewer = await getViewer();
  return <ReportButton target={{ dealId }} signedIn={Boolean(viewer)} returnTo={path} />;
}

async function SavedState({ dealId }: { dealId: string }) {
  const viewer = await getViewer();
  const saved = viewer ? await isSaved(viewer.id, dealId) : false;
  return <SaveButton dealId={dealId} initialSaved={saved} variant="full" className="w-full justify-center" />;
}

async function SellerTrust({ channelId, name }: { channelId: string; name: string }) {
  const s = await trustSignals(channelId);
  return s ? <TrustPanel s={s} name={name} /> : null;
}

async function DistanceFromViewer({ coords }: { coords: { lat: number; lng: number } | null }) {
  if (!coords) return null;
  const ctx = await getDiscoveryContext();
  if (!ctx.location) return null;
  return (
    <span className="text-muted-foreground">
      {" "}
      · {formatDistance(distanceMiles(ctx.location, coords), ctx.unit)} away
    </span>
  );
}

function ChannelCard({ deal }: { deal: Deal }) {
  const initials = deal.channel.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <section
      aria-label="Seller"
      className="relative flex items-center gap-3 rounded-2xl border p-4 transition hover:border-foreground/25"
    >
      <span
        className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground"
        aria-hidden
      >
        {deal.channel.avatarUrl ? (
          <FallbackImage
            src={deal.channel.avatarUrl}
            alt=""
            width={88}
            height={88}
            className="size-full object-cover"
            fallback={initials}
          />
        ) : (
          initials
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 font-semibold">
          <Link
            href={`/channels/${deal.channel.handle}`}
            className="truncate after:absolute after:inset-0 hover:underline focus-visible:outline-none"
          >
            {deal.channel.name}
          </Link>
          {deal.channel.verified ? (
            <BadgeCheck className="size-4 shrink-0 text-verified" aria-label="Verified business" />
          ) : null}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          @{deal.channel.handle} · {deal.channelKind === "BUSINESS" ? "Business" : "Individual seller"}
        </p>
      </div>
      <span className="hidden text-right text-xs text-muted-foreground sm:block">
        <span className="block text-sm font-semibold text-foreground tabular-nums">
          {deal.channelFollowers.toLocaleString("en-US")}
        </span>
        followers
      </span>
    </section>
  );
}

async function Related({ deal }: { deal: Deal }) {
  const ctx = await getDiscoveryContext();
  const area = areaFor(ctx);
  const [similar, more] = await Promise.all([
    similarDeals(deal, area, 10),
    moreFromChannel(deal.channelId, deal.id, 10),
  ]);
  if (ctx.viewerId) await markSaved([...similar, ...more], ctx.viewerId);
  return (
    <>
      {similar.length > 0 ? (
        <DealRail
          id="similar"
          title={area ? `Similar deals near ${ctx.location?.city}` : "Similar deals"}
          href={`/categories/${deal.category.slug}`}
          deals={similar}
          now={ctx.now}
          unit={ctx.unit}
          surface="deal.similar"
        />
      ) : null}
      {more.length > 0 ? (
        <DealRail
          id="more-from"
          title={`More from ${deal.channel.name}`}
          deals={more}
          now={ctx.now}
          unit={ctx.unit}
          surface="deal.channel"
        />
      ) : null}
      {similar.length + more.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          <CategoryIcon icon={deal.category.icon} className="size-5" />
          <span>
            No other {deal.category.name.toLowerCase()} deals right now.{" "}
            <Link href="/deals" className="font-medium text-primary hover:underline">
              Browse all deals
            </Link>
          </span>
        </div>
      ) : null}
    </>
  );
}

/** Records the view after the response is sent (never slows the page). */
async function ViewRecorder({ dealId, channelId }: { dealId: string; channelId: string }) {
  const [viewer, h] = await Promise.all([getViewer(), headers()]);
  const snapshot = new Headers(h);
  after(() => recordDealView({ id: dealId, channelId }, viewer?.id ?? null, "deal", snapshot));
  return null;
}

/** schema.org Product + Offer (only facts the seller provided). */
function JsonLd({ deal }: { deal: Deal }) {
  const url = `${siteConfig.url}/deals/${dealPathSegment(deal.slug, deal.shortId)}`;
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: deal.itemName ?? deal.title,
    description: deal.description.slice(0, 500),
    url,
    image: deal.images.map((i) => i.url),
    category: deal.category.name,
  };
  if (deal.dealPrice !== null) {
    data.offers = {
      "@type": "Offer",
      price: Number(deal.dealPrice).toFixed(2),
      priceCurrency: deal.currency,
      url,
      availability:
        deal.expired || deal.availability === "SOLD_OUT"
          ? "https://schema.org/OutOfStock"
          : deal.availability === "LIMITED"
            ? "https://schema.org/LimitedAvailability"
            : "https://schema.org/InStock",
      ...(deal.expiresAt ? { priceValidUntil: deal.expiresAt.slice(0, 10) } : {}),
      seller: { "@type": deal.channelKind === "BUSINESS" ? "Organization" : "Person", name: deal.channel.name },
    };
  }
  // Escape "<" so seller text can never close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
