import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

/** Read-only star row. `value` may be fractional (4.3 → four full stars + a 30% star). */
export function Stars({ value, className, label }: { value: number; className?: string; label?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-warning", className)}
      role="img"
      aria-label={label ?? `${value} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-flex">
            <Star className="size-[1em] text-muted-foreground/40" aria-hidden />
            {fill > 0 ? (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className="size-[1em] fill-current" aria-hidden />
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}
