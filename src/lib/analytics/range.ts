/**
 * Analytics date ranges. Days are UTC calendar days (rollups are stored per UTC
 * day). A range is inclusive [from, to]; the comparison period is the same
 * number of days immediately before it.
 */
export const PRESETS = { "7d": 7, "28d": 28, "90d": 90, "365d": 365 } as const;
export type Preset = keyof typeof PRESETS;
export const PRESET_LABEL: Record<Preset, string> = { "7d": "Last 7 days", "28d": "Last 28 days", "90d": "Last 90 days", "365d": "Last 12 months" };
export const MAX_RANGE_DAYS = 400;

export type DayRange = { from: string; to: string; days: number; preset: Preset | "custom" };

const DAY = 86_400_000;
export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const parseDay = (s: string) => new Date(`${s}T00:00:00.000Z`);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseDay(s).getTime()) && toDay(parseDay(s)) === s;

/** From URL params. Invalid input falls back to the last 28 days. */
export function parseRange(params: { range?: string; from?: string; to?: string }, now = new Date()): DayRange {
  const today = toDay(now);
  if (params.range === "custom" && isDay(params.from) && isDay(params.to)) {
    let from = params.from;
    let to = params.to > today ? today : params.to;
    if (from > to) [from, to] = [to, from];
    let days = Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY) + 1;
    if (days > MAX_RANGE_DAYS) {
      from = toDay(new Date(parseDay(to).getTime() - (MAX_RANGE_DAYS - 1) * DAY));
      days = MAX_RANGE_DAYS;
    }
    return { from, to, days, preset: "custom" };
  }
  const preset: Preset = params.range && params.range in PRESETS ? (params.range as Preset) : "28d";
  const days = PRESETS[preset];
  return { from: toDay(new Date(parseDay(today).getTime() - (days - 1) * DAY)), to: today, days, preset };
}

export function previousRange(r: DayRange): { from: string; to: string } {
  const to = new Date(parseDay(r.from).getTime() - DAY);
  return { from: toDay(new Date(to.getTime() - (r.days - 1) * DAY)), to: toDay(to) };
}

/** Every day in [from, to] as YYYY-MM-DD. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = parseDay(from).getTime(); t <= parseDay(to).getTime(); t += DAY) out.push(toDay(new Date(t)));
  return out;
}

/** Percent change, or null when there's no baseline. */
export function change(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

export function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? (numerator / denominator) * 100 : null;
}

export function rangeLabel(r: DayRange) {
  if (r.preset !== "custom") return PRESET_LABEL[r.preset];
  const f = (s: string) => parseDay(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${f(r.from)} – ${f(r.to)}`;
}

/** Neutralize spreadsheet formulas in exported cells (CSV injection). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
