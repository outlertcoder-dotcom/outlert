import { z } from "zod";
import { toE164 } from "@/lib/phone";
import { normalizeHandle } from "@/lib/slug";
import { validateOutboundUrl } from "@/lib/url";
import { countryCodeSchema, isValidPostalCode } from "./common";

export const handleSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const h = normalizeHandle(v);
    if (!h) {
      ctx.addIssue({
        code: "custom",
        message: "3–30 characters: lowercase letters, numbers and underscores, starting with a letter or number",
      });
      return z.NEVER;
    }
    return h;
  });

export const createChannelSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter at least 2 characters")
      .max(60, "Keep it under 60 characters")
      .refine((v) => !/[<>{}\u0000-\u001f]/.test(v), "Remove special characters like < > { }"),
    handle: handleSchema,
    kind: z.enum(["INDIVIDUAL", "BUSINESS"]),
    categoryId: z.string().min(1, "Choose a category"),
    city: z.string().trim().min(2, "Enter a city").max(80),
    region: z.string().trim().max(80),
    postalCode: z.string().trim().max(12),
    countryCode: countryCodeSchema,
    acceptSellerTerms: z.literal(true, { error: "Please accept the seller guidelines" }),
  })
  .refine((v) => v.postalCode === "" || isValidPostalCode(v.postalCode, v.countryCode), {
    path: ["postalCode"],
    message: "Enter a valid postal code for the selected country",
  });
export type CreateChannelInput = z.input<typeof createChannelSchema>;

/** US states for the region picker (other countries use free text). */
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

/* ---------------- Phase 5: channel settings ---------------- */


const plainText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v), "Remove control characters");

const optionalUrl = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    const check = validateOutboundUrl(withScheme);
    if (!check.ok) {
      ctx.addIssue({ code: "custom", message: check.reason === "NOT_HTTPS" ? "Use a secure https:// link" : "Enter a valid web address" });
      return z.NEVER;
    }
    if (check.warnings.includes("URL_SHORTENER")) {
      ctx.addIssue({ code: "custom", message: "Use the full address, not a link shortener" });
      return z.NEVER;
    }
    return check.url;
  });

const optionalPhone = z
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

export const channelNameSchema = createChannelSchema.shape.name;

export const channelProfileSchema = z.object({
  name: channelNameSchema,
  kind: z.enum(["INDIVIDUAL", "BUSINESS"]),
  categoryId: z.string().min(1, "Choose a category"),
  description: plainText(1000),
});
export type ChannelProfileInput = z.input<typeof channelProfileSchema>;

export const SOCIAL_PLATFORMS = {
  instagram: { label: "Instagram", hosts: ["instagram.com"] },
  facebook: { label: "Facebook", hosts: ["facebook.com", "fb.com"] },
  x: { label: "X (Twitter)", hosts: ["x.com", "twitter.com"] },
  tiktok: { label: "TikTok", hosts: ["tiktok.com"] },
  youtube: { label: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  linkedin: { label: "LinkedIn", hosts: ["linkedin.com"] },
} as const;
export type SocialPlatform = keyof typeof SOCIAL_PLATFORMS;

const socialUrl = (platform: SocialPlatform) =>
  optionalUrl.refine((v) => {
    if (!v) return true;
    const host = new URL(v).hostname.replace(/^www\./, "").replace(/^m\./, "");
    return SOCIAL_PLATFORMS[platform].hosts.some((h) => host === h || host.endsWith(`.${h}`));
  }, `Enter your ${SOCIAL_PLATFORMS[platform].label} profile link`);

export const channelContactSchema = z.object({
  websiteUrl: optionalUrl,
  publicEmail: z
    .string()
    .trim()
    .max(254)
    .transform((v, ctx) => {
      if (!v) return null;
      if (!z.email().safeParse(v).success) {
        ctx.addIssue({ code: "custom", message: "Enter a valid email address" });
        return z.NEVER;
      }
      return v.toLowerCase();
    }),
  phone: optionalPhone,
  whatsapp: optionalPhone,
  social: z.object(Object.fromEntries((Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]).map((p) => [p, socialUrl(p)])) as Record<SocialPlatform, ReturnType<typeof socialUrl>>),
});
export type ChannelContactInput = z.input<typeof channelContactSchema>;

export const channelLocationSchema = z
  .object({
    line1: plainText(120),
    city: z.string().trim().min(2, "Enter a city").max(80),
    region: z.string().trim().max(80),
    postalCode: z.string().trim().max(12),
    countryCode: countryCodeSchema,
    showAddress: z.boolean(),
  })
  .refine((v) => v.postalCode === "" || isValidPostalCode(v.postalCode, v.countryCode), { path: ["postalCode"], message: "Enter a valid postal code for the selected country" })
  .refine((v) => !v.showAddress || v.line1.length >= 3, { path: ["line1"], message: "Add a street address to show it publicly" });
export type ChannelLocationInput = z.input<typeof channelLocationSchema>;

export const HANDLE_CHANGE_COOLDOWN_DAYS = 30;
