import { getCountries } from "libphonenumber-js";
import { z } from "zod";
import { isValidTimeZone } from "@/lib/time";

/** ISO 3166-1 alpha-2 codes we can format phones/addresses for. */
export const COUNTRY_CODES = getCountries();

export const personNameSchema = z
  .string()
  .trim()
  .min(2, "Enter at least 2 characters")
  .max(60, "Keep it under 60 characters")
  .refine((v) => !/[<>{}\u0000-\u001f]/.test(v), "Remove special characters like < > { }")
  .refine((v) => !/https?:\/\/|www\./i.test(v), "Names can't contain links");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"))
  .pipe(z.string().max(254));

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .refine((v) => v.trim().length === v.length, "Remove spaces at the start or end");

export const countryCodeSchema = z
  .string()
  .toUpperCase()
  .refine((v) => (COUNTRY_CODES as string[]).includes(v), "Choose a country");

export const timeZoneSchema = z.string().refine(isValidTimeZone, "Choose a valid time zone");

/** A City table id chosen from a picker (GeoNames id); null when nothing was chosen. */
export const cityIdSchema = z.number().int().positive().max(2_147_483_647).nullable();

const POSTAL_PATTERNS: Record<string, RegExp> = {
  US: /^\d{5}(-\d{4})?$/,
  CA: /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/,
  GB: /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/,
  PK: /^\d{5}$/,
  IN: /^\d{6}$/,
  AU: /^\d{4}$/,
  DE: /^\d{5}$/,
};

/** Country-aware postal code check; unknown countries get a permissive shape check. */
export function isValidPostalCode(code: string, country: string): boolean {
  const v = code.trim();
  const pattern = POSTAL_PATTERNS[country.toUpperCase()];
  return pattern ? pattern.test(v) : /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(v);
}

/** Estimate password strength 0–4 without a dictionary (the server also checks breaches in production). */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!pw) return { score: 0, label: "" };
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes >= 2) score++;
  if (classes >= 3 && pw.length >= 12) score++;
  if (/^(.)\1+$/.test(pw) || /^(password|12345|qwerty|letmein|welcome)/i.test(pw)) score = 0;
  const s = Math.min(score, 4) as 0 | 1 | 2 | 3 | 4;
  return { score: s, label: ["Too weak", "Weak", "Fair", "Good", "Strong"][s]! };
}
