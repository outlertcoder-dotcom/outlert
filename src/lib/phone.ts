import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/**
 * Normalize a user-entered phone number to E.164 ("+14155550123").
 * `defaultCountry` is the user's or channel's country (never assume US globally).
 */
export function toE164(input: string, defaultCountry: CountryCode = "US"): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** Human display in the number's own national format, or international when foreign. */
export function formatPhone(e164: string, viewerCountry: CountryCode = "US"): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  return parsed.country === viewerCountry ? parsed.formatNational() : parsed.formatInternational();
}
