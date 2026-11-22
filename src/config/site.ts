/**
 * Public, non-secret site configuration. Safe to import from client code.
 * Brand name and URL are driven by env so renaming the product is a config change.
 */
export const siteConfig = {
  name: process.env.NEXT_PUBLIC_APP_NAME ?? "Outlert",
  tagline: "Deals from the shops and sellers you follow",
  description:
    "Outlert is where shops, brands and independent sellers post their best deals. Follow the ones you like and never miss a discount on products, services, food or travel.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@outlert.com",
  legalEntity: process.env.NEXT_PUBLIC_LEGAL_ENTITY ?? "Outlert",
  mediaBaseUrl: process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "",
  defaults: {
    country: "US",
    currency: "USD",
    locale: "en-US",
    /** Used only when neither the user nor the browser provides a time zone. */
    timeZone: "America/New_York",
  },
} as const;

export type SiteConfig = typeof siteConfig;
