import localFont from "next/font/local";

/**
 * Rethink Sans (variable, 400–800), self-hosted: no build-time or runtime
 * dependency on Google Fonts. License: SIL Open Font License (OFL-LICENSE.txt).
 */
export const rethinkSans = localFont({
  // Latin subset (covers English and Western European accents). Add the
  // latin-ext file from @fontsource-variable/rethink-sans when expanding markets.
  src: [{ path: "./rethink-sans-latin-wght-normal.woff2", weight: "400 800", style: "normal" }],
  variable: "--font-rethink-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

/**
 * Inter (variable, 100–900) for body text, labels and numbers: very readable at small sizes, tabular figures for
 * prices. Rethink Sans stays for headings and the wordmark. Self-hosted, Latin subset. License: INTER-OFL-LICENSE.txt.
 */
export const inter = localFont({
  src: [{ path: "./inter-latin-wght-normal.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-inter",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});
