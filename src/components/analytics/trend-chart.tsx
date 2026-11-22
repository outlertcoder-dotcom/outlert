"use client";

import { Table2 } from "lucide-react";
import { useId, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from "recharts";
import { cn } from "@/lib/cn";

export type TrendMetric = { key: string; label: string; description: string };
export type TrendPoint = { date: string; values: Record<string, number | null>; previous?: Record<string, number | null> | null };

const fmtDay = (d: string, long = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(long ? { year: "numeric", weekday: "short" } : {}), timeZone: "UTC" });
const compact = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/**
 * Metric over time: the selected period as an area, the previous period as a
 * dashed line. Hover shows both values for the day; a table view carries the
 * same numbers for keyboard and screen-reader users.
 */
export function TrendChart({ metrics, points, comparison = true, height = 260 }: { metrics: TrendMetric[]; points: TrendPoint[]; comparison?: boolean; height?: number }) {
  const [metric, setMetric] = useState(metrics[0]?.key ?? "");
  const [table, setTable] = useState(false);
  const id = useId();
  const m = metrics.find((x) => x.key === metric) ?? metrics[0]!;
  const data = points.map((p) => ({ date: p.date, current: p.values[metric] ?? null, previous: p.previous?.[metric] ?? null }));
  const total = data.reduce((n, d) => n + (d.current ?? 0), 0);
  const showPrev = comparison && data.some((d) => d.previous !== null);

  return (
    <figure className="flex flex-col gap-3" aria-labelledby={`${id}-cap`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Metric" className="flex flex-wrap gap-1">
          {metrics.map((x) => (
            <button
              key={x.key}
              role="tab"
              type="button"
              aria-selected={x.key === metric}
              onClick={() => setMetric(x.key)}
              className={cn("h-8 rounded-full px-3 text-sm font-medium transition-colors", x.key === metric ? "bg-primary-soft text-primary-soft-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5" aria-hidden>
            <span className="inline-block h-0.5 w-4 rounded bg-[var(--chart-current)]" /> This period
          </span>
          {showPrev ? (
            <span className="flex items-center gap-1.5" aria-hidden>
              <span className="inline-block w-4 border-t-2 border-dashed border-[var(--chart-previous)]" /> Previous period
            </span>
          ) : null}
          <button type="button" onClick={() => setTable((t) => !t)} aria-pressed={table} className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-muted hover:text-foreground">
            <Table2 className="size-3.5" aria-hidden /> {table ? "Show chart" : "Show table"}
          </button>
        </div>
      </div>
      <figcaption id={`${id}-cap`} className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground tabular-nums">{total.toLocaleString("en-US")}</span> {m.label.toLowerCase()} · {m.description}
      </figcaption>

      {table ? (
        <div className="max-h-80 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Day</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{m.label}</th>
                {showPrev ? <th scope="col" className="px-3 py-2 text-right font-medium">Same day, previous period</th> : null}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.date} className="border-b last:border-0">
                  <td className="px-3 py-1.5">{fmtDay(d.date, true)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.current?.toLocaleString("en-US") ?? "—"}</td>
                  {showPrev ? <td className="px-3 py-1.5 text-right text-muted-foreground tabular-nums">{d.previous?.toLocaleString("en-US") ?? "—"}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-root" style={{ height }} aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d: string) => fmtDay(d)} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} tickFormatter={compact} />
              <Tooltip content={<ChartTooltip metricLabel={m.label} showPrev={showPrev} />} cursor={{ strokeWidth: 1 }} />
              {showPrev ? <Line className="chart-prev" type="monotone" dataKey="previous" dot={false} activeDot={false} isAnimationActive={false} /> : null}
              <Area className="chart-cur" type="monotone" dataKey="current" activeDot={{ r: 4 }} isAnimationActive={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

function ChartTooltip({ active, payload, metricLabel, showPrev }: TooltipProps<number, string> & { metricLabel: string; showPrev: boolean }) {
  if (!active || !payload?.length) return null;
  const cur = payload.find((p) => p.dataKey === "current")?.value;
  const prev = payload.find((p) => p.dataKey === "previous")?.value;
  const date = (payload[0]?.payload as { date?: string } | undefined)?.date ?? "";
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{date ? fmtDay(date, true) : null}</p>
      <p className="flex items-center gap-2">
        <span className="inline-block h-0.5 w-3 bg-[var(--chart-current)]" aria-hidden />
        <strong className="tabular-nums">{(cur ?? 0).toLocaleString("en-US")}</strong>
        <span className="text-muted-foreground">{metricLabel}</span>
      </p>
      {showPrev && prev !== undefined && prev !== null ? (
        <p className="mt-0.5 flex items-center gap-2 text-muted-foreground">
          <span className="inline-block w-3 border-t border-dashed border-[var(--chart-previous)]" aria-hidden />
          <span className="tabular-nums">{prev.toLocaleString("en-US")}</span> previous period
        </p>
      ) : null}
    </div>
  );
}
