import { customAlphabet } from "nanoid";

const SHORT_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** 8 chars of base36 ≈ 2.8e12 combinations; collisions are retried by the service. */
export const createShortId = customAlphabet(SHORT_ID_ALPHABET, 8);

/** Turn a title into URL words: "50% off Nike Air Max!" -> "50-off-nike-air-max". */
export function slugify(input: string, maxLength = 60): string {
  const base = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= maxLength) return base || "deal";
  const cut = base.slice(0, maxLength);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, "");
}

/** Canonical deal path segment: "<slug>-<shortId>". */
export function dealPathSegment(slug: string, shortId: string): string {
  return `${slug}-${shortId}`;
}

/** Extract the shortId from "<slug>-<shortId>"; null if malformed. */
export function parseDealPathSegment(segment: string): string | null {
  const m = /-([a-z0-9]{6,12})$/.exec(segment) ?? /^([a-z0-9]{6,12})$/.exec(segment);
  return m?.[1] ?? null;
}

const RESERVED_HANDLES = new Set([
  "admin",
  "owner",
  "api",
  "app",
  "auth",
  "business",
  "channels",
  "deals",
  "dashboard",
  "help",
  "login",
  "logout",
  "settings",
  "signup",
  "support",
  "search",
  "about",
  "terms",
  "privacy",
  "contact",
  "go",
  "static",
  "media",
  "www",
  "root",
  "system",
  "staff",
  "moderator",
  "official",
  "verified",
  "null",
  "undefined",
]);

/** Normalize a channel handle; returns null if invalid or reserved. */
export function normalizeHandle(input: string): string | null {
  const h = input.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(h)) return null;
  if (RESERVED_HANDLES.has(h)) return null;
  return h;
}
