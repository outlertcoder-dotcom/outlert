/**
 * Countries offered in the location picker. Each needs place data in the `PostalCode` table:
 *   pnpm geo:import US             (GeoNames postal codes: ZIP search + cities)
 *   pnpm geo:import --places PK SA (GeoNames populated places: cities only)
 * The first entry is the default when the viewer's country is unknown or unsupported.
 */
export const PICKER_COUNTRIES = [
  { code: "US", name: "United States", postalSearch: true },
  { code: "PK", name: "Pakistan", postalSearch: false },
  { code: "SA", name: "Saudi Arabia", postalSearch: false },
] as const;

export type PickerCountry = (typeof PICKER_COUNTRIES)[number];

export function pickerCountry(code: string | null | undefined): PickerCountry {
  return PICKER_COUNTRIES.find((c) => c.code === code?.toUpperCase()) ?? PICKER_COUNTRIES[0];
}
