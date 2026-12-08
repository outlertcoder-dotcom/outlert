import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The one discount label on the site ("38% off", "Buy one, get one"): red pill, white text. Cards use `sm`, the deal
 * page `lg`. Wording comes from offerParts() (`off`, else `label`) so every surface says the same thing.
 */
export function DiscountBadge({ children, size = "sm", className }: { children: ReactNode; size?: "sm" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm bg-deal leading-none font-semibold whitespace-nowrap text-deal-foreground tabular-nums",
        size === "sm" ? "px-1.5 py-1 text-[13px] sm:px-2 sm:text-sm" : "px-2.5 py-1.5 text-base",
        className,
      )}
    >
      {children}
    </span>
  );
}
