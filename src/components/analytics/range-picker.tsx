"use client";

import { CalendarRange } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { PRESET_LABEL, type DayRange, type Preset } from "@/lib/analytics/range";

/** Date filter shared by business and platform analytics. State lives in the URL. */
export function RangePicker({ range, today }: { range: DayRange; today: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [open, setOpen] = useState(false);
  const go = (next: Record<string, string | undefined>) => {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    start(() => router.push(`${pathname}?${u}`, { scroll: false }));
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-2 transition-opacity", pending && "opacity-60")} aria-busy={pending}>
      <div className="inline-flex rounded-lg border bg-card p-0.5" role="group" aria-label="Date range">
        {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={range.preset === p}
            onClick={() => go({ range: p, from: undefined, to: undefined })}
            className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors", range.preset === p ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-accent")}
          >
            {p === "365d" ? "12 months" : p.replace("d", " days")}
          </button>
        ))}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant={range.preset === "custom" ? "default" : "outline"} size="sm">
            <CalendarRange aria-hidden /> {range.preset === "custom" ? `${range.from} → ${range.to}` : "Custom"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              go({ range: "custom", from, to });
            }}
          >
            <label className="flex flex-col gap-1 text-sm font-medium">
              From
              <input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal" required />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              To
              <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal" required />
            </label>
            <p className="text-xs text-muted-foreground">Up to 400 days. Days are in UTC.</p>
            <Button type="submit" size="sm">
              Apply
            </Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
