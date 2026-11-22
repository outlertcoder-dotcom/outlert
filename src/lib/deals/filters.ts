import { z } from "zod";

/**
 * Listing filters, parsed from URL search params (shared by /deals, /search,
 * category pages). Unknown or invalid values fall back to defaults instead of
 * erroring, so hand-edited URLs never break a page.
 */
export const SORTS = ["newest", "trending", "discount", "ending", "price_asc", "relevance"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_LABELS: Record<Sort, string> = {
  newest: "Newest",
  trending: "Trending",
  discount: "Biggest discount",
  ending: "Ending soon",
  price_asc: "Lowest price",
  relevance: "Best match",
};

export const DEAL_TYPE_LABELS = {
  PHYSICAL_PRODUCT: "Products",
  DIGITAL_PRODUCT: "Digital",
  SERVICE: "Services",
  FOOD_DINING: "Food & dining",
  TRAVEL_STAY: "Travel & stays",
  SUBSCRIPTION: "Subscriptions",
} as const;
export type DealTypeKey = keyof typeof DEAL_TYPE_LABELS;

export const WITHIN = { "24h": 1, "7d": 7, "30d": 30 } as const;
export const RADII = [10, 25, 50, 100] as const;
export const PAGE_SIZE = 24;

const loose = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional().catch(undefined));
const money = loose(z.coerce.number().min(0).max(1_000_000));

export const filtersSchema = z.object({
  q: loose(z.string().trim().max(100)),
  category: loose(z.string().regex(/^[a-z0-9-]{1,60}$/)),
  type: loose(z.enum(Object.keys(DEAL_TYPE_LABELS) as [DealTypeKey, ...DealTypeKey[]])),
  how: loose(z.enum(["online", "local"])),
  minPrice: money,
  maxPrice: money,
  minDiscount: loose(z.coerce.number().int().min(0).max(95)),
  within: loose(z.enum(Object.keys(WITHIN) as ["24h", "7d", "30d"])),
  sort: loose(z.enum(SORTS)),
  /** "near" (default when a location is known) or "everywhere". */
  scope: loose(z.enum(["near", "everywhere"])),
  radius: loose(z.coerce.number().int().refine((v) => (RADII as readonly number[]).includes(v))),
  page: loose(z.coerce.number().int().min(1).max(500)),
});
export type Filters = z.infer<typeof filtersSchema>;

export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const flat = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  return filtersSchema.parse(flat);
}

/** Serialize back to a query string, dropping defaults/empties. */
export function filtersToQuery(f: Partial<Filters>, overrides: Partial<Record<keyof Filters, string | number | undefined | null>> = {}): string {
  const merged: Record<string, unknown> = { ...f, ...overrides };
  const out = new URLSearchParams();
  for (const key of ["q", "category", "type", "how", "minPrice", "maxPrice", "minDiscount", "within", "sort", "scope", "radius", "page"] as const) {
    const v = merged[key];
    if (v === undefined || v === null || v === "") continue;
    if (key === "page" && Number(v) === 1) continue;
    out.set(key, String(v));
  }
  const s = out.toString();
  return s ? `?${s}` : "";
}

export function activeFilterCount(f: Filters): number {
  return [f.category, f.type, f.how, f.minPrice, f.maxPrice, f.minDiscount, f.within].filter((v) => v !== undefined).length;
}
