import { BadgeCheck, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import { formatDistance, formatPlace } from "@/lib/geo";
import type { DealCard as Deal } from "@/server/modules/deals/types";
import { DealImage } from "./deal-image";
import { Expiry } from "./expiry";
import { offerParts } from "./offer";
import { SaveButton } from "./save-button";

/**
 * The unit of the whole product. One link (the title stretches over the card)
 * so screen readers hear one name; the save button sits above it.
 */
export function DealCard({
  deal,
  now,
  unit = "mi",
  position,
  surface,
  priority,
}: {
  deal: Deal;
  now: number;
  unit?: "mi" | "km";
  position?: number;
  surface?: string;
  priority?: boolean;
}) {
  const o = offerParts(deal);
  const place = deal.isOnline ? null : deal.location;
  return (
    <article
      className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition focus-within:ring-2 focus-within:ring-ring hover:-translate-y-0.5 hover:shadow-md"
      data-deal-id={deal.id}
      data-surface={surface}
      data-position={position}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        <DealImage
          image={deal.image}
          icon={deal.category.icon}
          title={deal.title}
          sizes="(min-width:1280px) 20vw, (min-width:768px) 30vw, 50vw"
          priority={priority}
          className="transition duration-300 group-hover:scale-[1.03]"
        />
        {o.pct ? (
          <span className="absolute top-2.5 left-2.5 rounded-md bg-deal px-2 py-0.5 text-sm font-bold text-deal-foreground tabular-nums shadow-sm">
            {o.pct}
          </span>
        ) : null}
        <div className="absolute top-2 right-2 z-10">
          <SaveButton dealId={deal.id} initialSaved={deal.saved} />
        </div>
        {deal.expiresAt ? (
          <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium shadow-sm backdrop-blur-sm">
            <Expiry expiresAt={deal.expiresAt} serverNow={now} compact />
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-3.5">
        {deal.why ? (
          <p className="flex items-center gap-1 text-[11px] font-medium text-primary">
            <Sparkles className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{deal.why}</span>
          </p>
        ) : null}
        <div className="flex items-baseline gap-2">
          {o.price ? <span className="text-lg leading-none font-bold tabular-nums">{o.price}</span> : null}
          {o.was ? <span className="text-sm text-muted-foreground tabular-nums line-through">{o.was}</span> : null}
          {!o.price && o.label ? <span className="text-base leading-none font-bold text-deal">{o.label}</span> : null}
        </div>
        <h3 className="line-clamp-2 text-sm leading-snug font-medium">
          <Link href={deal.href} className="after:absolute after:inset-0 focus-visible:outline-none" prefetch={false}>
            {deal.title}
          </Link>
        </h3>
        <div className="mt-auto flex flex-col gap-1 pt-1 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate">{deal.channel.name}</span>
            {deal.channel.verified ? (
              <BadgeCheck className="size-3.5 shrink-0 text-verified" aria-label="Verified business" />
            ) : null}
          </span>
          {place ? (
            <span className="flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {deal.distanceMiles !== undefined ? `${formatDistance(deal.distanceMiles, unit)} · ` : ""}
                {formatPlace(place)}
              </span>
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function DealCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card" aria-hidden>
      <div className="aspect-[4/3] animate-pulse bg-muted" />
      <div className="space-y-2 p-3.5">
        <div className="h-5 w-20 animate-pulse rounded bg-muted" />
        <div className="h-4 w-full animate-pulse rounded bg-muted" />
        <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
