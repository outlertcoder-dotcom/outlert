/**
 * Money helpers. Amounts travel as decimal STRINGS ("19.99") between layers and
 * are stored as NUMERIC(14,4). Never use JS floats for arithmetic on prices:
 * we work in integer minor units (bigint) and convert at the edges.
 */

const MAX_MAJOR_DIGITS = 10; // NUMERIC(14,4) => 10 digits before the decimal point

/** Number of minor-unit digits for a currency (USD 2, JPY 0, KWD 3). */
export function currencyDigits(currency: string): number {
  const opts = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions();
  return opts.maximumFractionDigits ?? 2;
}

export function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: code });
    return Intl.supportedValuesOf("currency").includes(code);
  } catch {
    return false;
  }
}

/**
 * Parse a user-entered amount into integer minor units for `currency`.
 * Accepts "1,299.50", "1299.5", "  12 ". Rejects negatives, exponents and
 * more decimals than the currency allows. Returns null when invalid.
 */
export function parseAmountToMinor(input: string, currency: string): bigint | null {
  const digits = currencyDigits(currency);
  const cleaned = input.trim().replace(/,/g, "");
  const re = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  if (!re.test(cleaned)) return null;
  const [whole = "0", frac = ""] = cleaned.split(".");
  if (whole.replace(/^0+/, "").length > MAX_MAJOR_DIGITS) return null;
  return BigInt(whole) * 10n ** BigInt(digits) + BigInt(frac.padEnd(digits, "0") || "0");
}

/** Integer minor units -> canonical decimal string ("1299.50"). */
export function minorToDecimalString(minor: bigint, currency: string): string {
  const digits = currencyDigits(currency);
  if (digits === 0) return minor.toString();
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const base = 10n ** BigInt(digits);
  const s = `${abs / base}.${(abs % base).toString().padStart(digits, "0")}`;
  return neg ? `-${s}` : s;
}

/** Decimal string (from DB / Prisma.Decimal.toString()) -> minor units. */
export function decimalStringToMinor(value: string, currency: string): bigint {
  const digits = currencyDigits(currency);
  const [whole = "0", frac = ""] = value.split(".");
  // Stored with 4 decimals; round half-up to the currency's precision.
  const keep = frac.slice(0, digits).padEnd(digits, "0");
  const next = frac.charAt(digits);
  let minor = BigInt(whole) * 10n ** BigInt(digits) + BigInt(keep || "0");
  if (next !== "" && Number(next) >= 5) minor += 1n;
  return minor;
}

/**
 * Discount percentage, rounded to 2 decimals, as a decimal string ("35.00").
 * Returns null when it can't be computed (missing prices, original <= 0,
 * or deal price above original).
 */
export function computeDiscountPercent(originalMinor: bigint | null, dealMinor: bigint | null): string | null {
  if (originalMinor === null || dealMinor === null) return null;
  if (originalMinor <= 0n || dealMinor < 0n || dealMinor > originalMinor) return null;
  // percent * 100 (basis points of a percent), rounded half-up, in integer math
  const scaled = ((originalMinor - dealMinor) * 10000n * 2n + originalMinor) / (originalMinor * 2n);
  return `${scaled / 100n}.${(scaled % 100n).toString().padStart(2, "0")}`;
}

/** Locale-aware currency formatting for display. */
export function formatMoney(value: string | number, currency: string, locale = "en-US"): string {
  const n = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(n);
}

/** "35%" style display; whole numbers drop decimals. */
export function formatPercent(value: string | number, locale = "en-US"): string {
  const n = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: n % 1 === 0 ? 0 : 1 }).format(n) + "%";
}
