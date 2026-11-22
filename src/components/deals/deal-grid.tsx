import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { DealCard as Deal } from "@/server/modules/deals/types";
import { DealCard, DealCardSkeleton } from "./deal-card";
import { ImpressionTracker } from "./impression-tracker";

const GRID = "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5";

export function DealGrid({ deals, now, unit, surface }: { deals: Deal[]; now: number; unit?: "mi" | "km"; surface: string }) {
  return (
    <ImpressionTracker>
      <ul className={GRID}>
        {deals.map((d, i) => (
          <li key={d.id}>
            <DealCard deal={d} now={now} unit={unit} surface={surface} position={i} priority={i < 4} />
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

/** Horizontal, snap-scrolling row for home sections. Native scroll: works with touch, trackpad and keyboard. */
export function DealRail({ id, title, subtitle, href, hrefLabel = "See all", deals, now, unit, surface, action }: { id: string; title: string; subtitle?: ReactNode; href?: string; hrefLabel?: string; deals: Deal[]; now: number; unit?: "mi" | "km"; surface: string; action?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} subtitle={subtitle} href={href} hrefLabel={hrefLabel} action={action} />
      <ImpressionTracker>
        <ul className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 [scrollbar-width:thin] sm:-mx-4 sm:scroll-px-4 sm:gap-4 sm:px-4" aria-label={title}>
          {deals.map((d, i) => (
            <li key={d.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[23.5%] xl:w-[18.8%] 2xl:w-[15.8%]">
              <DealCard deal={d} now={now} unit={unit} surface={surface} position={i} />
            </li>
          ))}
        </ul>
      </ImpressionTracker>
    </section>
  );
}

export function SectionHeader({ id, title, subtitle, href, hrefLabel = "See all", action }: { id: string; title: string; subtitle?: ReactNode; href?: string; hrefLabel?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-semibold tracking-tight sm:text-xl">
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
          <div key={i} className="w-[46%] shrink-0 sm:w-[31%] md:w-[23.5%] xl:w-[18.8%] 2xl:w-[15.8%]">
            <DealCardSkeleton />
          </div>
        ))}
      </div>
    </section>
  );
}
