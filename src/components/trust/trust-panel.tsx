import { BadgeCheck, CalendarDays, ShieldCheck, Sparkles, Tag } from "lucide-react";
import type { TrustSignals } from "@/server/modules/trust/signals";

/** Plain-language facts about a seller. Shows only what's true and positive; never a moderation record. */
export function TrustPanel({ s, name }: { s: TrustSignals; name: string }) {
  const since = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date(s.since));
  const items = [
    s.verified ? { icon: BadgeCheck, cls: "text-verified", text: `${s.business ? "Business" : "Identity"} verified by Outlert` } : null,
    { icon: CalendarDays, cls: "text-muted-foreground", text: `On Outlert since ${since}` },
    s.totalDeals > 0 ? { icon: Tag, cls: "text-muted-foreground", text: `${s.totalDeals} ${s.totalDeals === 1 ? "deal" : "deals"} posted · ${s.liveDeals} live now` } : null,
    s.clean90 ? { icon: ShieldCheck, cls: "text-success", text: "No rule problems in the last 90 days" } : null,
    s.isNew ? { icon: Sparkles, cls: "text-primary", text: "New seller — our team checks their first deals" } : null,
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));
  return (
    <section aria-label={`About ${name}`} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-foreground">About this seller</h2>
      <ul className="flex flex-col gap-1.5">
        {items.map((i) => (
          <li key={i.text} className="flex items-start gap-2">
            <i.icon className={`mt-0.5 size-4 shrink-0 ${i.cls}`} aria-hidden />
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
