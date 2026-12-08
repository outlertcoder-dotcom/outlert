import Link from "next/link";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/cn";

/**
 * Brand mark: an "O" (Outlert) with a red alert dot (a deal just dropped). Theme-aware: the tile is the brand colour,
 * the dot the deal colour. App icons are generated from the same drawing by scripts/brand/icons.mjs.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--primary)" />
      <circle cx="15.5" cy="16.5" r="8" fill="none" stroke="var(--primary-foreground)" strokeWidth="4" />
      <circle cx="23.2" cy="8.8" r="3.6" fill="var(--deal)" stroke="var(--primary)" strokeWidth="1.6" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        "flex items-center gap-2 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <LogoMark />
      <span className="font-display text-[1.3rem] leading-none font-extrabold tracking-tight">{siteConfig.name}</span>
    </Link>
  );
}
