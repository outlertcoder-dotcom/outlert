/**
 * Pure geography helpers (safe on client and server).
 * Distances use the haversine formula on a spherical Earth: accurate to ~0.5%,
 * plenty for "deals near you".
 */
export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_MI = 3958.7613;
const KM_PER_MI = 1.609344;

/** Countries that use miles on road signs. Everyone else gets kilometres. */
const MILE_COUNTRIES = new Set(["US", "GB", "LR", "MM", "PR", "GU", "VI", "AS", "MP"]);

export function distanceUnit(countryCode: string | null | undefined): "mi" | "km" {
  return MILE_COUNTRIES.has((countryCode ?? "US").toUpperCase()) ? "mi" : "km";
}

const toRad = (d: number) => (d * Math.PI) / 180;

export function distanceMiles(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Axis-aligned box that contains the circle (pre-filter for an index; refine with distanceMiles). */
export function boundingBox(center: LatLng, radiusMiles: number) {
  const dLat = radiusMiles / 69.0;
  const cos = Math.max(Math.cos(toRad(center.lat)), 0.01);
  const dLng = radiusMiles / (69.172 * cos);
  return {
    minLat: Math.max(-90, center.lat - dLat),
    maxLat: Math.min(90, center.lat + dLat),
    minLng: Math.max(-180, center.lng - dLng),
    maxLng: Math.min(180, center.lng + dLng),
  };
}

/** "0.4 mi", "3.2 mi", "18 mi" (or km). */
export function formatDistance(miles: number, unit: "mi" | "km"): string {
  const v = unit === "km" ? miles * KM_PER_MI : miles;
  if (v < 0.1) return `< 0.1 ${unit}`;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${unit}`;
}

/** Search radii tried in order when nearby results are thin. */
export const RADIUS_STEPS_MI = [25, 50, 100] as const;

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

/* ---------------- Countries, regions and place labels ---------------- */

/** US states (and DC, PR) by USPS code. US addresses store the code in `region`. */
export const US_STATES: [code: string, name: string][] = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
  ["PR", "Puerto Rico"],
];

/** "TX" for "TX", "tx" or "Texas"; null when it isn't a US state. */
export function usStateCode(region: string | null | undefined): string | null {
  const r = region?.trim();
  if (!r) return null;
  const hit = US_STATES.find(([code, name]) => code === r.toUpperCase() || name.toLowerCase() === r.toLowerCase());
  return hit ? hit[0] : null;
}

/** Short forms people expect in a compact label ("Abu Dhabi, UAE"). */
const SHORT_COUNTRY_NAMES: Record<string, string> = { AE: "UAE", GB: "UK", US: "USA" };
let displayNames: Intl.DisplayNames | null = null;

/** "United Arab Emirates", or with `short` "UAE". Falls back to the code for unknown regions. */
export function countryName(countryCode: string, opts: { short?: boolean } = {}): string {
  const cc = countryCode.toUpperCase();
  if (opts.short && SHORT_COUNTRY_NAMES[cc]) return SHORT_COUNTRY_NAMES[cc];
  try {
    displayNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return displayNames.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

/** Old free-text addresses were sometimes typed in lower case ("karachi"); show them capitalised. */
export function tidyPlaceName(name: string | null | undefined): string {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  return /\p{Lu}/u.test(n) ? n : n.replace(/(^|[\s'-])(\p{Ll})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/**
 * One label for a place everywhere (location chip, cards, deal and channel pages, share images,
 * admin lists): US places get the state code ("Austin, TX"), everywhere else the country
 * ("Abu Dhabi, UAE", "Karachi, Pakistan") so a region code is never mistaken for a US state.
 */
export function formatPlace(p: { city?: string | null; region?: string | null; countryCode?: string | null }): string {
  const city = tidyPlaceName(p.city);
  const cc = p.countryCode?.trim().toUpperCase();
  if (!cc) return [city, p.region?.trim()].filter(Boolean).join(", ");
  if (cc === "US") return [city, usStateCode(p.region) ?? p.region?.trim()].filter(Boolean).join(", ") || countryName(cc, { short: true });
  return [city, countryName(cc, { short: true })].filter(Boolean).join(", ");
}

/**
 * Countries whose addresses have no postal codes (or where buyers don't use them), so the
 * field is hidden and location comes from the city and map pin instead.
 */
export const NO_POSTAL_CODE_COUNTRIES = new Set([
  "AE", "QA", "HK", "MO", "YE", "SY", "LY", "AO", "AG", "AW", "BS", "BZ", "BJ", "BW", "BF", "BI", "CM", "CF", "KM", "CG", "CD", "CI", "DJ", "DM", "GQ", "ER", "FJ", "GM", "GH", "GD", "GY", "KI", "ML", "MR", "MW", "NR", "RW", "KN", "LC", "ST", "SC", "SL", "SB", "SO", "SR", "TL", "TG", "TO", "TV", "UG", "VU", "ZW",
]);

export const usesPostalCode = (countryCode: string | null | undefined) => !NO_POSTAL_CODE_COUNTRIES.has((countryCode ?? "").toUpperCase());

export const postalCodeLabel = (countryCode: string | null | undefined) => ((countryCode ?? "").toUpperCase() === "US" ? "ZIP code" : "Postal code");

const REGION_LABELS: Record<string, string> = { US: "State", IN: "State", AU: "State", AE: "Emirate", PK: "Province", CA: "Province", SA: "Region", GB: "Nation" };

/** What the first-level region is called in a country ("State", "Emirate", "Province"…). */
export const regionLabel = (countryCode: string | null | undefined) => REGION_LABELS[(countryCode ?? "").toUpperCase()] ?? "Region";

/** How a city's region is stored on an address: the state code in the US, the province / emirate name elsewhere. */
export function regionForAddress(city: { countryCode: string; admin1Code: string | null; admin1Name: string | null }): string | null {
  if (city.countryCode === "US") return usStateCode(city.admin1Code) ?? city.admin1Code;
  return city.admin1Name ?? null;
}

/** Strips accents and case so "dubai" matches "Dubaï" and "sao paulo" matches "São Paulo". */
export function foldForSearch(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
