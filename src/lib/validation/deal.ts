import { dealEndOn } from "@/lib/deals/expiry";
import { z } from "zod";
import { toE164 } from "@/lib/phone";
import { validateOutboundUrl } from "@/lib/url";
import { US_STATES } from "./channel";
import { cityIdSchema, isValidPostalCode } from "./common";

/**
 * Deal editor input. The browser sends strings; the schema normalizes them.
 * Two modes share one shape:
 *  - "draft":   formats are checked, but most fields may be empty.
 *  - "publish": everything a buyer needs must be present and consistent.
 * The server always re-parses with the same schema.
 */
export const DEAL_TYPES = [
  "PHYSICAL_PRODUCT",
  "DIGITAL_PRODUCT",
  "SERVICE",
  "FOOD_DINING",
  "TRAVEL_STAY",
  "SUBSCRIPTION",
] as const;
export const REDEMPTION_METHODS = ["EXTERNAL_LINK", "AFFILIATE_LINK", "CONTACT_SELLER", "IN_STORE"] as const;
export const OFFER_KINDS = ["PRICE_DROP", "PERCENT_OFF", "BOGO", "FREEBIE", "OTHER"] as const;
/** Prices can be listed in these currencies. The editor defaults to the channel country's (currencyForCountry). */
export const CURRENCIES = [
  "USD",
  "AED",
  "PKR",
  "SAR",
  "INR",
  "GBP",
  "EUR",
  "QAR",
  "KWD",
  "BHD",
  "OMR",
  "JOD",
  "EGP",
  "TRY",
  "MAD",
  "BDT",
  "LKR",
  "NPR",
  "CAD",
  "AUD",
  "NZD",
  "MXN",
  "BRL",
  "CHF",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "ZAR",
  "NGN",
  "KES",
  "SGD",
  "MYR",
  "IDR",
  "PHP",
  "THB",
  "HKD",
  "CNY",
  "JPY",
  "KRW",
] as const;
export const MAX_DEAL_IMAGES = 10;
export const MAX_EXPIRY_DAYS = 366;

export const DEAL_TYPE_OPTIONS: Record<(typeof DEAL_TYPES)[number], { label: string; hint: string }> = {
  PHYSICAL_PRODUCT: { label: "Product", hint: "Something physical people buy" },
  DIGITAL_PRODUCT: { label: "Digital product", hint: "Software, courses, downloads" },
  SERVICE: { label: "Service", hint: "Repairs, cleaning, classes, appointments" },
  FOOD_DINING: { label: "Food & dining", hint: "Restaurants, cafés, takeaway" },
  TRAVEL_STAY: { label: "Travel & stays", hint: "Hotels, tours, flights" },
  SUBSCRIPTION: { label: "Subscription", hint: "Memberships and recurring plans" },
};
export const REDEMPTION_OPTIONS: Record<(typeof REDEMPTION_METHODS)[number], { label: string; hint: string }> = {
  EXTERNAL_LINK: { label: "On my website", hint: "Buyers tap through to your site" },
  AFFILIATE_LINK: { label: "Affiliate link", hint: "You earn a commission; we label it" },
  CONTACT_SELLER: { label: "Contact me", hint: "Buyers call, WhatsApp or email you" },
  IN_STORE: { label: "In store", hint: "Buyers visit your location" },
};
export const OFFER_OPTIONS: Record<(typeof OFFER_KINDS)[number], { label: string; hint: string }> = {
  PRICE_DROP: { label: "Price drop", hint: "Was $X, now $Y" },
  PERCENT_OFF: { label: "Percent off", hint: "e.g. 20% off everything" },
  BOGO: { label: "Buy one, get one", hint: "BOGO and multi-buy offers" },
  FREEBIE: { label: "Free", hint: "Free item or service" },
  OTHER: { label: "Other offer", hint: "Bundles, free delivery, gifts" },
};

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v), "Remove special control characters");

const money = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const clean = v.replace(/[,\s]/g, "").replace(/^[$€£₹]/, "");
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) {
      ctx.addIssue({ code: "custom", message: "Enter an amount like 49 or 49.99" });
      return z.NEVER;
    }
    return Number(clean);
  });

/** "20" or "20%" → 20. Whole percentages only, like a shop sign. */
const percent = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v.replace(/\s*%$/, ""));
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      ctx.addIssue({ code: "custom", message: "Enter a whole number from 1 to 99" });
      return z.NEVER;
    }
    return n;
  });

const isoDate = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Pick a valid date and time" });
      return z.NEVER;
    }
    return d;
  });

const url = (kind: "external" | "affiliate") =>
  z
    .string()
    .trim()
    .max(2048)
    .transform((v, ctx) => {
      if (!v) return null;
      const check = validateOutboundUrl(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      if (!check.ok) {
        ctx.addIssue({
          code: "custom",
          message: check.reason === "NOT_HTTPS" ? "Use a secure https:// link" : "Enter a valid public web address",
        });
        return z.NEVER;
      }
      if (check.warnings.includes("URL_SHORTENER")) {
        ctx.addIssue({
          code: "custom",
          message:
            kind === "affiliate"
              ? "Use the full affiliate link, not a shortened one, so buyers can see where it goes"
              : "Use the full address, not a link shortener",
        });
        return z.NEVER;
      }
      return check.url;
    });

const phone = z
  .string()
  .trim()
  .max(30)
  .transform((v, ctx) => {
    if (!v) return null;
    const e164 = toE164(v);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. +1 512 555 0100" });
      return z.NEVER;
    }
    return e164;
  });

export const dealInputSchema = z.object({
  title: text(140),
  itemName: text(140),
  description: text(5000),
  dealType: z.enum(DEAL_TYPES),
  categoryId: z.string().trim().max(40),
  offerKind: z.enum(OFFER_KINDS),
  currency: z.enum(CURRENCIES),
  originalPrice: money,
  dealPrice: money,
  /** PERCENT_OFF only: the advertised percentage (prices aren't used for these offers). */
  percentOff: percent,
  offerSummary: text(80),
  couponCode: z
    .string()
    .trim()
    .max(64)
    .refine((v) => v === "" || /^[A-Za-z0-9_-]{2,64}$/.test(v), "Letters, numbers, - and _ only")
    .transform((v) => (v ? v.toUpperCase() : null)),
  redemptionMethod: z.enum(REDEMPTION_METHODS),
  externalUrl: url("external"),
  affiliateUrl: url("affiliate"),
  contactPhone: phone,
  location: z.enum(["channel", "custom", "none"]),
  address: z.object({
    line1: text(120),
    /** Chosen from the city list (countries we have one for). */
    cityId: cityIdSchema,
    city: text(80),
    region: text(80),
    postalCode: text(12),
    countryCode: z.string().trim().length(2).toUpperCase(),
  }),
  availability: z.enum(["AVAILABLE", "LIMITED", "SOLD_OUT"]),
  startsAt: isoDate,
  /** Always stored as 11:59 PM Eastern on the chosen date (see src/lib/deals/expiry.ts). */
  expiresAt: isoDate.transform((d) => (d ? dealEndOn(d) : null)),
  terms: text(3000),
  images: z
    .array(z.object({ assetId: z.string().min(1).max(40), alt: text(200) }))
    .max(MAX_DEAL_IMAGES, `Up to ${MAX_DEAL_IMAGES} photos`),
});
export type DealFormInput = z.input<typeof dealInputSchema>;
export type DealInput = z.output<typeof dealInputSchema>;

/** Discount the platform shows, computed from the seller's prices (never typed by the seller). */
export function computeDiscount(original: number | null, deal: number | null): number | null {
  if (original === null || deal === null || original <= 0 || deal > original) return null;
  // Multiply before dividing so 25.125 rounds to 25.13 (no binary-fraction drift).
  return Math.round(((original - deal) * 10000) / original) / 100;
}

/** The discount buyers see: computed from the prices, or the advertised percentage for "Percent off" offers. */
export function dealDiscount(
  v: Pick<DealInput, "offerKind" | "originalPrice" | "dealPrice" | "percentOff">,
): number | null {
  if (v.offerKind === "PERCENT_OFF") return v.percentOff;
  return computeDiscount(v.originalPrice, v.dealPrice);
}

/** Offers the minimum-discount rule (setting deals.minDiscountPercent) applies to. BOGO, free and other offers have no comparable percentage. */
export const MIN_DISCOUNT_OFFERS: readonly DealInput["offerKind"][] = ["PRICE_DROP", "PERCENT_OFF"];

/** "8%" or "9.6%": never rounded up past the threshold. */
export const formatDiscount = (d: number) => `${Math.floor(d * 10) / 10}%`;

export const minDiscountMessage = (discount: number, min: number) =>
  `Buyers will see ${formatDiscount(discount)} off — deals need at least ${min}% off to be published`;

/** The highest deal price (in cents) that still gives at least `minPercent` off `original`. */
export function maxDealPriceFor(original: number, minPercent: number): number {
  let cents = Math.floor(original * (100 - minPercent) + 1e-6);
  while (cents > 0 && (computeDiscount(original, cents / 100) ?? 0) < minPercent) cents -= 1;
  return cents / 100;
}

type Mode = "draft" | "publish";
export type DealRuleOptions = { now?: Date; minDiscountPercent?: number };

/**
 * Cross-field rules. `now` is injectable for tests (otherwise read at validation time).
 * `minDiscountPercent` (platform setting, 0 = off) applies when publishing only: drafts may be below it.
 */
export function dealRules(mode: Mode, opts: Date | DealRuleOptions = {}) {
  const o: DealRuleOptions = opts instanceof Date ? { now: opts } : opts;
  return (v: DealInput, ctx: z.RefinementCtx) => {
    const now = o.now ?? new Date();
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const pub = mode === "publish";

    if (v.title.length < (pub ? 8 : 3))
      issue(["title"], pub ? "Write a title of at least 8 characters" : "Add a title (at least 3 characters)");
    if (!v.categoryId) issue(["categoryId"], "Choose a category");

    // Pricing integrity: the DB also enforces these.
    if (v.originalPrice !== null && v.dealPrice !== null && v.dealPrice > v.originalPrice)
      issue(["dealPrice"], "The deal price can't be higher than the original price");
    if (v.offerKind === "PRICE_DROP") {
      if (v.originalPrice === null) issue(["originalPrice"], "Add the original price");
      if (v.dealPrice === null) issue(["dealPrice"], "Add the deal price");
      if (v.originalPrice !== null && v.dealPrice !== null && v.dealPrice === v.originalPrice)
        issue(["dealPrice"], "A price drop needs a lower deal price");
      if (v.originalPrice === 0) issue(["originalPrice"], "The original price must be more than 0");
    }

    if (!pub) return;

    if (v.description.length < 30) issue(["description"], "Describe the deal in at least 30 characters");
    if (v.offerKind === "PERCENT_OFF" && v.percentOff === null) issue(["percentOff"], "Enter how much is off, e.g. 20");
    if ((v.offerKind === "OTHER" || v.offerKind === "BOGO") && !v.offerSummary)
      issue(["offerSummary"], "Sum up the offer, e.g. “Buy 2, get 1 free”");
    const min = o.minDiscountPercent ?? 0;
    const discount = dealDiscount(v);
    if (min > 0 && MIN_DISCOUNT_OFFERS.includes(v.offerKind) && discount !== null && discount < min) {
      issue([v.offerKind === "PERCENT_OFF" ? "percentOff" : "dealPrice"], minDiscountMessage(discount, min));
    }

    if (v.redemptionMethod === "EXTERNAL_LINK" && !v.externalUrl)
      issue(["externalUrl"], "Add the link where buyers get the deal");
    if (v.redemptionMethod === "AFFILIATE_LINK" && !v.affiliateUrl) issue(["affiliateUrl"], "Add your affiliate link");
    if (v.redemptionMethod === "IN_STORE" && v.location === "none")
      issue(["location"], "In-store deals need a location");
    if (v.location === "custom") {
      if (v.address.cityId === null && v.address.city.length < 2) issue(["address", "cityId"], "Choose the city");
      if (v.address.countryCode === "US" && v.address.region && !US_STATES.some(([c]) => c === v.address.region))
        issue(["address", "region"], "Choose a state");
      if (v.address.postalCode && !isValidPostalCode(v.address.postalCode, v.address.countryCode))
        issue(["address", "postalCode"], "Enter a valid postal code");
    }

    if (!v.expiresAt) issue(["expiresAt"], "Choose the date the deal ends");
    if (v.expiresAt) {
      if (v.expiresAt.getTime() <= now.getTime() + 15 * 60_000)
        issue(["expiresAt"], "The end date must be in the future");
      if (v.expiresAt.getTime() > now.getTime() + MAX_EXPIRY_DAYS * 86_400_000)
        issue(["expiresAt"], "Deals can run for up to a year. Renew it later if it's still on");
    }
    if (v.startsAt && v.expiresAt && v.expiresAt <= v.startsAt)
      issue(["expiresAt"], "The end date must be after the start date");
    if (v.startsAt && v.startsAt.getTime() > now.getTime() + 90 * 86_400_000)
      issue(["startsAt"], "Schedule deals at most 90 days ahead");
    if (v.availability === "SOLD_OUT") issue(["availability"], "Sold-out deals can't be published");
  };
}

export const draftDealSchema = dealInputSchema.superRefine(dealRules("draft"));
/** Publish validation without the platform's minimum discount (see publishDealSchemaFor). */
export const publishDealSchema = dealInputSchema.superRefine(dealRules("publish"));
/** Publish validation with the platform's minimum discount (setting deals.minDiscountPercent). */
export const publishDealSchemaFor = (minDiscountPercent: number) =>
  dealInputSchema.superRefine(dealRules("publish", { minDiscountPercent }));

/** An empty editor (new deal). */
export function emptyDealForm(defaults: {
  currency?: string;
  hasChannelAddress: boolean;
  countryCode?: string;
}): DealFormInput {
  return {
    title: "",
    itemName: "",
    description: "",
    dealType: "PHYSICAL_PRODUCT",
    categoryId: "",
    offerKind: "PRICE_DROP",
    currency: (CURRENCIES as readonly string[]).includes(defaults.currency ?? "")
      ? (defaults.currency as DealFormInput["currency"])
      : "USD",
    originalPrice: "",
    dealPrice: "",
    percentOff: "",
    offerSummary: "",
    couponCode: "",
    redemptionMethod: "IN_STORE",
    externalUrl: "",
    affiliateUrl: "",
    contactPhone: "",
    location: defaults.hasChannelAddress ? "channel" : "none",
    address: {
      line1: "",
      cityId: null,
      city: "",
      region: "",
      postalCode: "",
      countryCode: defaults.countryCode ?? "US",
    },
    availability: "AVAILABLE",
    startsAt: "",
    expiresAt: "",
    terms: "",
    images: [],
  };
}
