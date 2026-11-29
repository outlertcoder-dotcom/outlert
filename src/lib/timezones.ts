import { countryName } from "@/lib/geo";
import { gmtOffsetLabel, zoneOffsetMs } from "@/lib/time";
import { ZONE_COUNTRIES } from "@/lib/timezone-countries";

/**
 * Friendly time-zone choices, like major sites: "(GMT+04:00) Dubai", grouped and sorted by
 * offset, searchable by city, country ("UAE"), zone name ("Gulf") or abbreviation ("PKT").
 * The stored value is always the IANA id.
 */
export type ZoneOption = { value: string; label: string; description: string; keywords: string; group: string; offsetMinutes: number };

/** Abbreviations people search for (Intl only names US zones in English). */
const ABBREVIATIONS: Record<string, string> = {
  "Asia/Dubai": "GST", "Asia/Muscat": "GST", "Asia/Karachi": "PKT", "Asia/Riyadh": "AST KSA", "Asia/Qatar": "AST", "Asia/Bahrain": "AST",
  "Asia/Kuwait": "AST", "Asia/Baghdad": "AST", "Asia/Kolkata": "IST", "Asia/Calcutta": "IST", "Asia/Colombo": "IST", "Asia/Dhaka": "BST",
  "Asia/Kathmandu": "NPT", "Asia/Katmandu": "NPT", "Asia/Kabul": "AFT", "Asia/Tehran": "IRST", "Asia/Tashkent": "UZT", "Asia/Singapore": "SGT",
  "Asia/Kuala_Lumpur": "MYT", "Asia/Jakarta": "WIB", "Asia/Manila": "PHT PST", "Asia/Hong_Kong": "HKT", "Asia/Shanghai": "CST China",
  "Asia/Tokyo": "JST", "Asia/Seoul": "KST", "Asia/Bangkok": "ICT", "Asia/Ho_Chi_Minh": "ICT", "Asia/Saigon": "ICT", "Europe/London": "GMT BST UK",
  "Europe/Dublin": "GMT IST", "Europe/Lisbon": "WET WEST", "Europe/Paris": "CET CEST", "Europe/Berlin": "CET CEST", "Europe/Madrid": "CET CEST",
  "Europe/Rome": "CET CEST", "Europe/Amsterdam": "CET CEST", "Europe/Athens": "EET EEST", "Europe/Istanbul": "TRT", "Europe/Moscow": "MSK",
  "Africa/Cairo": "EET", "Africa/Lagos": "WAT", "Africa/Nairobi": "EAT", "Africa/Johannesburg": "SAST", "Africa/Casablanca": "WET",
  "America/New_York": "EST EDT ET Eastern", "America/Chicago": "CST CDT CT Central", "America/Denver": "MST MDT MT Mountain",
  "America/Phoenix": "MST Arizona", "America/Los_Angeles": "PST PDT PT Pacific", "America/Anchorage": "AKST Alaska", "Pacific/Honolulu": "HST Hawaii",
  "America/Toronto": "EST EDT Eastern", "America/Vancouver": "PST PDT Pacific", "America/Halifax": "AST ADT Atlantic", "America/Sao_Paulo": "BRT",
  "America/Mexico_City": "CST", "Australia/Sydney": "AEST AEDT", "Australia/Melbourne": "AEST AEDT", "Australia/Perth": "AWST",
  "Pacific/Auckland": "NZST NZDT", "UTC": "UTC GMT Coordinated Universal Time",
};

function longName(zone: string, at: Date): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "long" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

export function zoneOption(zone: string, at: Date = new Date()): ZoneOption {
  const gmt = gmtOffsetLabel(zone, at);
  const city = zone === "UTC" ? "UTC" : (zone.split("/").pop() ?? zone).replace(/_/g, " ");
  const ccs = (ZONE_COUNTRIES[zone] ?? "").split(" ").filter(Boolean);
  const countries = ccs.map((c) => `${countryName(c)} ${countryName(c, { short: true })}`).join(" ");
  return {
    value: zone,
    label: `(${gmt}) ${city}`,
    description: ccs.length === 1 ? countryName(ccs[0]!, { short: true }) : "",
    keywords: [zone.replace(/_/g, " "), longName(zone, at), ABBREVIATIONS[zone] ?? "", countries, ccs.join(" ")].join(" "),
    group: gmt,
    offsetMinutes: Math.round(zoneOffsetMs(at, zone) / 60_000),
  };
}

/** Every zone the browser knows, sorted by current offset, then city. `include` adds a stored value the list lacks. */
export function timeZoneOptions(include?: string | null, at: Date = new Date()): ZoneOption[] {
  const zones = new Set(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []);
  zones.add("UTC");
  if (include) zones.add(include);
  return [...zones].map((z) => zoneOption(z, at)).sort((a, b) => a.offsetMinutes - b.offsetMinutes || a.label.localeCompare(b.label));
}

/** The zone for a country with exactly one (AE → Asia/Dubai, PK → Asia/Karachi); null for multi-zone countries like the US. */
export function soleZoneForCountry(countryCode: string | null | undefined): string | null {
  const cc = (countryCode ?? "").toUpperCase();
  if (!cc) return null;
  const zones = Object.entries(ZONE_COUNTRIES)
    .filter(([, ccs]) => ccs.split(" ").includes(cc))
    .map(([z]) => z);
  // Legacy and modern spellings of the same zone count once (Asia/Calcutta = Asia/Kolkata).
  const distinct = new Set(zones.map((z) => new Intl.DateTimeFormat("en-US", { timeZone: z }).resolvedOptions().timeZone));
  return distinct.size === 1 ? zones[0]! : null;
}
