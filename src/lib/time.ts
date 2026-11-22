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
