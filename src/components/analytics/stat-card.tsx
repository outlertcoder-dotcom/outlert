import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { change } from "@/lib/analytics/range";

/** A headline number with its change against the previous period. */
export function StatCard({ label, value, previous, format = "number", hint, invert = false }: { label: string; value: number | null; previous?: number | null; format?: "number" | "percent"; hint?: string; invert?: boolean }) {
  const fmt = (v: number | null) => (v === null ? "—" : format === "percent" ? `${v.toFixed(1)}%` : v.toLocaleString("en-US"));
  const delta = value !== null && previous !== undefined && previous !== null ? (format === "percent" ? value - previous : change(value, previous)) : undefined;
  const good = delta !== undefined && delta !== null && (invert ? delta < 0 : delta > 0);
  const bad = delta !== undefined && delta !== null && (invert ? delta > 0 : delta < 0);
  return (
    <li className="flex flex-col gap-1 rounded-xl border bg-card p-4 shadow-xs">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tracking-tight tabular-nums">{fmt(value)}</span>
      {delta !== undefined ? (
        <span className={cn("flex items-center gap-0.5 text-xs tabular-nums", good ? "text-success" : bad ? "text-destructive" : "text-muted-foreground")}>
          {delta === null ? (
            "New this period"
          ) : (
            <>
              {delta > 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : delta < 0 ? <ArrowDownRight className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
              {delta === 0 ? "No change" : format !== "percent" && delta >= 1000 ? `${Math.floor(delta / 100 + 1)}× more` : `${delta > 0 ? "+" : ""}${delta.toFixed(format === "percent" ? 1 : 0)}${format === "percent" ? " pts" : "%"}`}
              <span className="sr-only"> compared with the previous period</span>
              <span className="text-muted-foreground" aria-hidden>
                {" "}
                vs previous
              </span>
            </>
          )}
        </span>
      ) : null}
      {hint ? <span className="text-[11px] leading-snug text-muted-foreground">{hint}</span> : null}
    </li>
  );
}
