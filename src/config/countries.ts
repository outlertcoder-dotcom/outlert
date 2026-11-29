import { countryName } from "@/lib/geo";
import { COUNTRY_CODES } from "@/lib/validation/common";

/**
 * Countries in the pickers. Cities for every country come from the City table
 * (`pnpm geo:import-cities ALL`); ZIP / postal-code search additionally needs postal data
 * (`pnpm geo:import US`), listed here.
 */
export const POSTAL_SEARCH_COUNTRIES: ReadonlySet<string> = new Set(["US"]);

/** Extra words people type for a country ("UAE", "Britain"). */
const COUNTRY_KEYWORDS: Record<string, string> = {
  AE: "UAE Emirates Dubai",
  GB: "UK Britain England Scotland Wales",
  US: "USA America",
  SA: "KSA Saudi",
  KR: "Korea South",
  KP: "Korea North",
  NL: "Holland",
  CZ: "Czech",
  CI: "Ivory Coast",
};

export type CountryOption = { value: string; label: string; keywords: string };

let cached: CountryOption[] | null = null;

/** Every country, alphabetical by English name, with search keywords. */
export function countryOptions(): CountryOption[] {
  cached ??= (COUNTRY_CODES as string[])
    .map((code) => ({ value: code, label: countryName(code), keywords: `${code} ${COUNTRY_KEYWORDS[code] ?? ""}`.trim() }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return cached;
}
