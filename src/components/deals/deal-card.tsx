import { BadgeCheck, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import { Stars } from "@/components/reviews/stars";
import { formatDistance, formatPlace } from "@/lib/geo";
import type { DealCard as Deal } from "@/server/modules/deals/types";
import { DealImage } from "./deal-image";
import { DiscountBadge } from "./discount-badge";
import { Expiry } from "./expiry";
import { moneyParts, offerParts } from "./offer";
import { SaveButton } from "./save-button";

/**
 * The unit of the whole product, in the familiar retail layout: photo tile, red discount pill + deadline, big price
 * with the list price struck, two-line title, rating, place, and the shop link. No box around it: the photo tile
 * carries the shape. One link (the title stretches over the card) so screen readers hear one name; the shop link
 * (and Save on the Saved page) sit above it.
 */
export function DealCard({
  deal,
  now,
  unit = "mi",
  position,
  surface,
  priority,
  showSave = false,
}: {
  deal: Deal;
  now: number;
  unit?: "mi" | "km";
  position?: number;
  surface?: string;
  priority?: boolean;
  /** Saved page only: a Save toggle in the footer so people can unsave from the list. */
  showSave?: boolean;
}) {
  const o = offerParts(deal);
  const price = deal.dealPrice !== null ? moneyParts(deal.dealPrice, deal.currency) : null;
  const badge = o.off ?? (o.price ? null : o.label);
  const place = deal.isOnline ? null : deal.location;
  return (
    <article
      className="group relative flex h-full flex-col gap-2 rounded-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-4 focus-within:ring-offset-background"
      data-deal-id={deal.id}
      data-surface={surface}
      data-position={position}
    >
      <div className="relative aspect-square overflow-hidden rounded-lg bg-tile">
        <DealImage
          image={deal.image}
          icon={deal.category.icon}
          title={deal.title}
          sizes="(min-width:1280px) 20vw, (min-width:768px) 30vw, 50vw"
          priority={priority}
          fit="contain"
          className="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
        />
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        {badge || deal.expiresAt ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] sm:text-sm">
            {badge ? (
              <DiscountBadge>{badge}</DiscountBadge>
            ) : null}
            {deal.expiresAt ? (
              <Expiry expiresAt={deal.expiresAt} serverNow={now} icon={false} className="font-semibold text-deal" />
            ) : null}
          </div>
        ) : null}

        {price ? (
          <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span>
              {price.prefix ? <span className="mr-px align-[0.6em] text-xs font-medium">{price.prefix}</span> : null}
              <span className="text-[22px] leading-none font-medium sm:text-[26px]">{price.amount}</span>
            </span>
            {o.was ? (
              <span className="text-[13px] text-muted-foreground sm:text-sm">
                List: <s>{o.was}</s>
              </span>
            ) : null}
          </p>
        ) : null}

        {deal.why ? (
          <p className="flex items-center gap-1 text-[11px] font-medium text-primary">
            <Sparkles className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{deal.why}</span>
          </p>
        ) : null}

        <h3 className="line-clamp-2 text-[15px] leading-snug text-foreground/90 sm:text-base">
          <Link href={deal.href} className="after:absolute after:inset-0 after:rounded-lg hover:text-primary focus-visible:outline-none" prefetch={false}>
            {deal.title}
          </Link>
        </h3>

        {deal.rating ? (
          <p className="flex items-center gap-1 text-sm">
            <span className="tabular-nums">{deal.rating.average.toFixed(1)}</span>
            <Stars value={deal.rating.average} className="text-[15px] text-amber-500" label={`${deal.rating.average} out of 5 stars`} />
            <span className="text-primary tabular-nums">({deal.rating.count.toLocaleString("en-US")})</span>
          </p>
        ) : null}

        <div className="mt-auto flex flex-col gap-1 text-sm sm:text-[15px]">
          {place ? (
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {deal.distanceMiles !== undefined ? `${formatDistance(deal.distanceMiles, unit)} · ` : ""}
                {formatPlace(place)}
              </span>
            </span>
          ) : null}
          <Link
            href={`/channels/${deal.channel.handle}`}
            prefetch={false}
            className="relative z-10 flex max-w-full min-w-0 items-center gap-1 self-start text-primary hover:underline"
          >
            <span className="truncate">Shop {deal.channel.name} deals</span>
            {deal.channel.verified ? <BadgeCheck className="size-3.5 shrink-0 text-verified" aria-label="Verified business" /> : null}
          </Link>
          {showSave ? (
            <div className="relative z-10 pt-1">
              <SaveButton dealId={deal.id} initialSaved={deal.saved} variant="full" className="h-8 px-3" />
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function DealCardSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      <div className="aspect-square animate-pulse rounded-lg bg-tile" />
      <div className="h-5 w-24 animate-pulse rounded bg-muted" />
      <div className="h-6 w-20 animate-pulse rounded bg-muted" />
      <div className="h-4 w-full animate-pulse rounded bg-muted" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
    </div>
  );
}
