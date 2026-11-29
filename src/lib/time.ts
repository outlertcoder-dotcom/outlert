/**
 * Time helpers. All instants are stored in UTC (timestamptz). Display uses the
 * viewer's IANA time zone: user setting -> browser -> platform default.
 */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function formatDateTime(
  date: Date | string,
  opts: { timeZone?: string; locale?: string; style?: "date" | "datetime" | "time" } = {},
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const { timeZone, locale = "en-US", style = "datetime" } = opts;
  const base: Intl.DateTimeFormatOptions =
    style === "date"
      ? { dateStyle: "medium" }
      : style === "time"
        ? { timeStyle: "short" }
        : { dateStyle: "medium", timeStyle: "short" };
  return new Intl.DateTimeFormat(locale, { ...base, timeZone }).format(d);
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago" / "in 2 days". Pure: pass `now` for deterministic output. */
export function formatRelative(date: Date | string, now: Date = new Date(), locale = "en-US"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diffSec = Math.round((d.getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diffSec) >= secs) return rtf.format(Math.round(diffSec / secs), unit);
  }
  return rtf.format(0, "minute").replace("this minute", "just now");
}

/* ---------------- Wall-clock time in a given zone (date pickers) ---------------- */

export type WallClock = { year: number; month: number; day: number; hour: number; minute: number };

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar date and time an instant shows in `timeZone` (month is 1–12). */
export function zonedParts(date: Date, timeZone: string): WallClock & { second: number } {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    partsFormatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute), second: Number(p.second) };
}

/** Milliseconds `timeZone` is ahead of UTC at `date` (Dubai: +4 h). */
export function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant when the clock in `timeZone` shows this wall-clock time. During a DST jump the
 * offset is re-checked once, so the result is always a real time in that zone.
 */
export function zonedTimeToUtc(w: WallClock, timeZone: string): Date {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const first = zoneOffsetMs(new Date(guess), timeZone);
  let t = guess - first;
  const second = zoneOffsetMs(new Date(t), timeZone);
  if (second !== first) t = guess - second;
  return new Date(t);
}

/** "(GMT+04:00)"-style offset label for a zone at a given moment. */
export function gmtOffsetLabel(timeZone: string, at: Date = new Date()): string {
  const mins = Math.round(zoneOffsetMs(at, timeZone) / 60_000);
  const sign = mins < 0 ? "-" : "+";
  const a = Math.abs(mins);
  return `GMT${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}