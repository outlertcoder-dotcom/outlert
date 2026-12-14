import { formatDateTime, zonedParts, zonedTimeToUtc } from "@/lib/time";

/**
 * Every deal ends at 11:59 PM Eastern Time on the end date the seller picks (owner rule, 2026-12-14).
 * The calendar date is taken in Eastern Time, so the same date means the same moment for every seller.
 */
export const DEAL_END_ZONE = "America/New_York";
export const DEAL_END_TIME = { hour: 23, minute: 59 } as const;
export const DEAL_END_LABEL = "11:59 PM Eastern Time";

/** 11:59 PM Eastern on the Eastern calendar date of `instant`. Handles daylight saving (EST/EDT). */
export function dealEndOn(instant: Date): Date {
  const p = zonedParts(instant, DEAL_END_ZONE);
  return zonedTimeToUtc({ year: p.year, month: p.month, day: p.day, ...DEAL_END_TIME }, DEAL_END_ZONE);
}

/** 11:59 PM Eastern on a calendar date given as YYYY-MM-DD. */
export function dealEndOnDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return zonedTimeToUtc({ year, month, day, ...DEAL_END_TIME }, DEAL_END_ZONE);
}

/** "Dec 20, 2026, 11:59 PM ET": the end moment as sellers and buyers are told. */
export function formatDealEnd(end: Date | string): string {
  return `${formatDateTime(end, { timeZone: DEAL_END_ZONE })} ET`;
}

/** The Eastern calendar date of `instant` as YYYY-MM-DD (for date inputs). */
export function easternDate(instant: Date): string {
  const p = zonedParts(instant, DEAL_END_ZONE);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
