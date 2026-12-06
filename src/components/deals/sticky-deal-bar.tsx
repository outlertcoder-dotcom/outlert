"use client";

import { ExternalLink, MessageCircle, Navigation } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type StickyAction =
  | { kind: "link"; href: string; rel: string; label: string; icon: "external" | "directions" }
  /** Contact details are revealed inside the main panel, so this scrolls there. */
  | { kind: "panel"; label: string };

/**
 * Phones and tablets: a bar above the tab bar with the price and the main action, shown only while the
 * page's own action panel (`#get-deal`) is off-screen, so the button is always one tap away.
 */
export function StickyDealBar({ price, was, label, action }: { price: string | null; was: string | null; label: string | null; action: StickyAction }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const panel = document.getElementById("get-deal");
    if (!panel) return;
    const io = new IntersectionObserver(([e]) => setShow(!e!.isIntersecting), { rootMargin: "0px 0px -64px 0px" });
    io.observe(panel);
    return () => io.disconnect();
  }, []);

  const Icon = action.kind === "panel" ? MessageCircle : action.icon === "directions" ? Navigation : ExternalLink;
  return (
    <div
      aria-hidden={!show}
      inert={!show}
      className={cn(
        "fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t bg-card/95 px-4 py-2.5 shadow-[0_-4px_16px_-8px_rgb(0_0_0/0.15)] backdrop-blur transition-transform duration-200 supports-[backdrop-filter]:bg-card/85 md:bottom-0 md:pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:hidden",
        show ? "translate-y-0" : "pointer-events-none translate-y-[calc(100%+4rem)]",
      )}
    >
      <div className="mx-auto flex max-w-2xl items-center gap-3">
        <div className="min-w-0 flex-1">
          {price ? (
            <p className="flex items-baseline gap-2">
              <span className="text-lg font-bold tabular-nums">{price}</span>
              {was ? <span className="truncate text-sm text-muted-foreground tabular-nums line-through">{was}</span> : null}
            </p>
          ) : null}
          {label ? <p className={cn("truncate font-semibold text-deal", price ? "text-xs" : "text-base")}>{label}</p> : null}
        </div>
        {action.kind === "link" ? (
          <Button asChild className="shrink-0">
            <a href={action.href} target="_blank" rel={action.rel}>
              {action.label} <Icon aria-hidden />
            </a>
          </Button>
        ) : (
          <Button className="shrink-0" onClick={() => document.getElementById("get-deal")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
            <Icon aria-hidden /> {action.label}
          </Button>
        )}
      </div>
    </div>
  );
}
