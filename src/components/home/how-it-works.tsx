import { ArrowRight, Handshake, Search, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";

const STEPS = [
  { icon: Search, title: "Find a deal", body: "Browse discounts from shops near you and online stores, or follow the ones you like." },
  { icon: Handshake, title: "Get it from the shop", body: "Visit the store, contact the seller or open their website. You deal with them directly." },
  { icon: ShieldCheck, title: "Your money stays with you", body: "Outlert never takes payments. Never pay a stranger by gift card or wire transfer." },
] as const;

/**
 * Trust in three plain steps (what Outlert is and isn't), plus the free invitation for shops. Static: prerendered.
 */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="rounded-2xl border p-6 sm:p-8">
        <h2 id="how-heading" className="text-lg font-bold tracking-tight sm:text-heading">
          How Outlert works
        </h2>
        <ol className="mt-5 grid gap-6 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="flex flex-col gap-2">
              <span className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Step {i + 1}</span>
              </span>
              <span className="font-semibold">{title}</span>
              <span className="text-sm text-muted-foreground">{body}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#0b3f3b] p-6 text-white sm:p-8">
        <div>
          <Store className="size-7 text-white/80" aria-hidden />
          <h2 className="mt-3 text-lg font-bold tracking-tight sm:text-heading">Own a shop? Post your deals free.</h2>
          <p className="mt-2 text-sm text-white/80">Open a channel in minutes. People nearby follow you and hear about every new deal.</p>
        </div>
        <Link
          href="/business/upgrade"
          className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-lg bg-white px-5 text-sm font-semibold text-[#0b3f3b] transition hover:bg-white/90 focus-visible:ring-[3px] focus-visible:ring-white/50 focus-visible:outline-none active:translate-y-px"
        >
          Start selling <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
