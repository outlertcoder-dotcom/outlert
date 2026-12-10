import { BadgeCheck, Globe, MapPin } from "lucide-react";
import Link from "next/link";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { RailScroller } from "@/components/deals/rail-scroller";
import { SectionHeader } from "@/components/deals/deal-grid";
import { formatDistance, formatPlace } from "@/lib/geo";
import type { ChannelCard } from "@/server/modules/channels/public";

/**
 * Shop discovery on the home page: compact tiles (picture, name, what they sell, where, live deals). The whole tile
 * opens the shop; following happens there, so the home page isn't a wall of Follow buttons.
 */
export function ShopRail({ id, title, subtitle, shops, unit = "mi" }: { id: string; title: string; subtitle?: string; shops: ChannelCard[]; unit?: "mi" | "km" }) {
  if (shops.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} subtitle={subtitle} href="/channels" hrefLabel="All shops" />
      <RailScroller label={title} className="scrollbar-none -mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 sm:-mx-4 sm:scroll-px-4 sm:gap-4 sm:px-4">
        {shops.map((s) => (
          <li key={s.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[23%] xl:w-[18.5%] min-[112rem]:w-[15.3%]">
            <Link
              href={`/channels/${s.handle}`}
              className="group flex h-full flex-col items-center gap-2 rounded-xl border bg-card p-4 text-center transition hover:border-foreground/25 hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <ChannelAvatar name={s.name} url={s.avatarUrl} size="lg" className="size-16 text-lg sm:size-20 sm:text-xl" />
              <span className="flex max-w-full min-w-0 items-center gap-1 font-semibold">
                <span className="truncate group-hover:text-primary">{s.name}</span>
                {s.verified ? <BadgeCheck className="size-4 shrink-0 text-verified" aria-label="Verified business" /> : null}
              </span>
              {s.category ? <span className="-mt-1.5 max-w-full truncate text-xs text-muted-foreground">{s.category}</span> : null}
              <span className="flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground">
                {s.isOnline ? <Globe className="size-3.5 shrink-0" aria-hidden /> : <MapPin className="size-3.5 shrink-0" aria-hidden />}
                <span className="truncate">
                  {s.isOnline ? "Online shop" : `${s.distanceMiles !== undefined ? `${formatDistance(s.distanceMiles, unit)} · ` : ""}${formatPlace(s)}`}
                </span>
              </span>
              <span className="mt-auto pt-1 text-sm font-medium text-primary tabular-nums">
                {s.activeDealCount} live {s.activeDealCount === 1 ? "deal" : "deals"}
              </span>
            </Link>
          </li>
        ))}
      </RailScroller>
    </section>
  );
}
