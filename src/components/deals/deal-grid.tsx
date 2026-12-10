import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { DealCard as Deal } from "@/server/modules/deals/types";
import { DealCard, DealCardSkeleton } from "./deal-card";
import { ImpressionTracker } from "./impression-tracker";
import { RailScroller } from "./rail-scroller";

// One card size everywhere: grids and home rails show the same number of cards per row.
// Cards have no box, so rows need more air than columns.
const GRID = "grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-10 xl:grid-cols-4 min-[86rem]:grid-cols-5 min-[112rem]:grid-cols-6";
const RAIL_ITEM = "w-[46%] shrink-0 sm:w-[31%] xl:w-[23.2%] min-[86rem]:w-[18.4%] min-[112rem]:w-[15.3%]";

export function DealGrid({ deals, now, unit, surface, showSave }: { deals: Deal[]; now: number; unit?: "mi" | "km"; surface: string; showSave?: boolean }) {
  return (
    <ImpressionTracker>
      <ul className={GRID}>
        {deals.map((d, i) => (
          <li key={d.id}>
            <DealCard deal={d} now={now} unit={unit} surface={surface} position={i} priority={i < 4} showSave={showSave} />
          </li>
        ))}
      </ul>
    </ImpressionTracker>
  );
}

export function DealGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className={GRID} role="status" aria-label="Loading deals">
      {Array.from({ length: count }, (_, i) => (
        <DealCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Horizontal, snap-scrolling row for home sections. Native scroll (touch, trackpad, keyboard) plus arrows on desktop. */
export function DealRail({ id, title, subtitle, href, hrefLabel = "See all", deals, now, unit, surface, action }: { id: string; title: string; subtitle?: ReactNode; href?: string; hrefLabel?: string; deals: Deal[]; now: number; unit?: "mi" | "km"; surface: string; action?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} subtitle={subtitle} href={href} hrefLabel={hrefLabel} action={action} />
      <ImpressionTracker>
        <RailScroller label={title} className="scrollbar-none -mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 sm:-mx-4 sm:scroll-px-4 sm:gap-5 sm:px-4">
          {deals.map((d, i) => (
            <li key={d.id} className={`${RAIL_ITEM} snap-start`}>
              <DealCard deal={d} now={now} unit={unit} surface={surface} position={i} />
            </li>
          ))}
        </RailScroller>
      </ImpressionTracker>
    </section>
  );
}

export function SectionHeader({ id, title, subtitle, href, hrefLabel = "See all", action }: { id: string; title: string; subtitle?: ReactNode; href?: string; hrefLabel?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-bold tracking-tight sm:text-heading">
          {title}
        </h2>
        {subtitle ? <div className="mt-0.5 text-sm text-muted-foreground">{subtitle}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {action}
        {href ? (
          <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            {hrefLabel} <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function DealRailSkeleton({ title }: { title: string }) {
  return (
    <section aria-label={`Loading ${title}`}>
      <div className="mb-3 h-6 w-40 animate-pulse rounded bg-muted" />
      <div className="flex gap-3 overflow-hidden sm:gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={RAIL_ITEM}>
            <DealCardSkeleton />
          </div>
        ))}
      </div>
    </section>
  );
}
