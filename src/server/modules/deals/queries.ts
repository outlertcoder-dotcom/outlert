import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { RedemptionMethod } from "@/generated/prisma/enums";
import { boundingBox, distanceMiles, RADIUS_STEPS_MI, type LatLng } from "@/lib/geo";
import { PAGE_SIZE, WITHIN, type Filters, type Sort } from "@/lib/deals/filters";
import { averageRating } from "@/lib/reviews";
import { dealPathSegment } from "@/lib/slug";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { withRetry } from "@/server/db/retry";
import { publicUrl } from "@/server/storage/r2";
import type { DealCard, DealDetail } from "./types";

/*
 * Read side of deals: cards, listings, search, home sections, detail.
 * Visibility rules live in publicDealWhere() (published, not hidden, channel
 * active, started, not expired). Location rule ("near" scope): online deals are
 * always included; local deals only inside the radius.
 */

export const ONLINE_METHODS: RedemptionMethod[] = ["EXTERNAL_LINK", "AFFILIATE_LINK"];
export const LOCAL_METHODS: RedemptionMethod[] = ["CONTACT_SELLER", "IN_STORE"];

const addressSelect = { city: true, region: true, latitude: true, longitude: true, countryCode: true } as const;

export const cardSelect = {
  id: true,
  shortId: true,
  slug: true,
  title: true,
  offerKind: true,
  offerSummary: true,
  currency: true,
  originalPrice: true,
  dealPrice: true,
  discountPercent: true,
  redemptionMethod: true,
  dealType: true,
  expiresAt: true,
  publishedAt: true,
  createdAt: true,
  reviewCount: true,
  ratingSum: true,
  images: { orderBy: { sortOrder: "asc" }, take: 1, select: { altText: true, asset: { select: { variants: true } } } },
  category: { select: { slug: true, name: true, icon: true, parent: { select: { icon: true } } } },
  address: { select: addressSelect },
  channel: {
    select: {
      handle: true,
      name: true,
      avatarKey: true,
      verificationStatus: true,
      showAddress: true,
      address: { select: addressSelect },
    },
  },
} satisfies Prisma.DealSelect;

type CardRow = Prisma.DealGetPayload<{ select: typeof cardSelect }>;

export function variantUrl(variants: unknown, which: "card" | "full" | "thumb"): string | null {
  if (!variants || typeof variants !== "object") return null;
  const key = (variants as Record<string, unknown>)[which];
  return typeof key === "string" ? publicUrl(key) : null;
}

export function toCard(row: CardRow, origin?: LatLng | null): DealCard {
  const addr = row.address ?? row.channel.address;
  let coords = addr?.latitude != null && addr.longitude != null ? { lat: Number(addr.latitude), lng: Number(addr.longitude) } : null;
  // Private seller location (channel address not shown): blur to ~1 km so distances
  // can't be used to triangulate someone's home.
  if (coords && !row.address && !row.channel.showAddress) coords = { lat: Math.round(coords.lat * 100) / 100, lng: Math.round(coords.lng * 100) / 100 };
  const isOnline = ONLINE_METHODS.includes(row.redemptionMethod);
  const img = row.images[0];
  const imgUrl = img ? variantUrl(img.asset.variants, "card") : null;
  const avg = averageRating(row.ratingSum, row.reviewCount);
  return {
    id: row.id,
    shortId: row.shortId,
    href: `/deals/${dealPathSegment(row.slug, row.shortId)}`,
    title: row.title,
    offerKind: row.offerKind,
    offerSummary: row.offerSummary,
    currency: row.currency,
    originalPrice: row.originalPrice?.toString() ?? null,
    dealPrice: row.dealPrice?.toString() ?? null,
    discountPercent: row.discountPercent != null ? Number(row.discountPercent) : null,
    redemptionMethod: row.redemptionMethod,
    dealType: row.dealType,
    isOnline,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    rating: avg !== null ? { average: avg, count: row.reviewCount } : null,
    image: imgUrl ? { url: imgUrl, alt: img?.altText ?? row.title } : null,
    category: { slug: row.category.slug, name: row.category.name, icon: row.category.icon ?? row.category.parent?.icon ?? null },
    channel: {
      handle: row.channel.handle,
      name: row.channel.name,
      verified: row.channel.verificationStatus === "VERIFIED",
      avatarUrl: row.channel.avatarKey ? publicUrl(row.channel.avatarKey) : null,
    },
    location: !isOnline && addr ? { city: addr.city, region: addr.region, countryCode: addr.countryCode } : null,
    coords: isOnline ? null : coords,
    distanceMiles: !isOnline && coords && origin ? distanceMiles(origin, coords) : undefined,
  };
}

export type NearArea = { center: LatLng; radiusMiles: number; city?: string; region?: string | null };

/** Local deals inside the area: the deal's own address, else its channel's address. */
function localInArea(area: NearArea): Prisma.DealWhereInput {
  const b = boundingBox(area.center, area.radiusMiles);
  const inBox = { latitude: { gte: b.minLat, lte: b.maxLat }, longitude: { gte: b.minLng, lte: b.maxLng } };
  const clauses: Prisma.DealWhereInput[] = [{ address: inBox }, { addressId: null, channel: { address: inBox } }];
  if (area.city) {
    // Addresses we couldn't geocode still match by city name.
    const cityMatch = { latitude: null, city: { equals: area.city, mode: "insensitive" as const }, ...(area.region ? { region: area.region } : {}) };
    clauses.push({ address: cityMatch }, { addressId: null, channel: { address: cityMatch } });
  }
  return { redemptionMethod: { in: LOCAL_METHODS }, OR: clauses };
}

async function categoryIds(slug: string): Promise<string[] | null> {
  const c = await db.category.findFirst({ where: { slug, isActive: true }, select: { id: true, children: { where: { isActive: true }, select: { id: true } } } });
  return c ? [c.id, ...c.children.map((x) => x.id)] : null;
}

export async function buildDealWhere(f: Filters, area: NearArea | null, now = new Date()): Promise<Prisma.DealWhereInput> {
  const and: Prisma.DealWhereInput[] = [publicDealWhere(now)];
  if (f.category) {
    const ids = await categoryIds(f.category);
    and.push({ categoryId: { in: ids ?? ["__none__"] } });
  }
  if (f.type) and.push({ dealType: f.type });
  if (f.how === "online") and.push({ redemptionMethod: { in: ONLINE_METHODS } });
  if (f.how === "local") and.push({ redemptionMethod: { in: LOCAL_METHODS } });
  if (f.minPrice !== undefined) and.push({ dealPrice: { gte: f.minPrice } });
  if (f.maxPrice !== undefined) and.push({ dealPrice: { lte: f.maxPrice } });
  if (f.minDiscount !== undefined) and.push({ discountPercent: { gte: f.minDiscount } });
  if (f.within) and.push({ publishedAt: { gte: new Date(now.getTime() - WITHIN[f.within] * 86_400_000) } });
  if (area) {
    // Near scope: everything online + local deals in the area. Far-away local deals are excluded.
    and.push({ OR: [{ redemptionMethod: { in: ONLINE_METHODS } }, localInArea(area)] });
  }
  return { AND: and };
}

function orderBy(sort: Sort): Prisma.DealOrderByWithRelationInput[] {
  switch (sort) {
    case "trending":
      return [{ trendingScore: "desc" }, { publishedAt: "desc" }, { id: "desc" }];
    case "discount":
      return [{ discountPercent: { sort: "desc", nulls: "last" } }, { publishedAt: "desc" }, { id: "desc" }];
    case "ending":
      return [{ expiresAt: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }, { id: "desc" }];
    case "price_asc":
      return [{ dealPrice: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }, { id: "desc" }];
    default:
      return [{ publishedAt: "desc" }, { id: "desc" }];
  }
}

/**
 * Full-text + fuzzy search over title, item name, description and the seller's
 * name/handle. Returns up to 500 ids, best first.
 */
export async function searchDealIds(q: string): Promise<string[]> {
  const query = q.trim().slice(0, 100);
  if (!query) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT d."id"
    FROM "Deal" d
    JOIN "Channel" c ON c."id" = d."channelId"
    CROSS JOIN websearch_to_tsquery('english', ${query}) AS q
    WHERE d."status" = 'PUBLISHED' AND d."deletedAt" IS NULL
      AND (
        d."searchVector" @@ q
        OR word_similarity(${query}, d."title") > 0.4
        OR d."title" ILIKE '%' || ${query} || '%'
        OR similarity(c."name", ${query}) > 0.35
        OR c."handle" = lower(${query})
      )
    ORDER BY
      ts_rank_cd(d."searchVector", q) * 2
      + word_similarity(${query}, d."title")
      + similarity(c."name", ${query}) * 0.5 DESC,
      d."publishedAt" DESC
    LIMIT 500`;
  return rows.map((r) => r.id);
}

export type DealPage = { items: DealCard[]; total: number; page: number; pageCount: number; sort: Sort };

/** Paged listing for /deals, /search and category pages (page links are crawlable). */
export async function listDeals(f: Filters, opts: { area: NearArea | null; viewerId?: string | null; now?: Date } = { area: null }): Promise<DealPage> {
  const now = opts.now ?? new Date();
  const page = f.page ?? 1;
  const sort: Sort = f.sort ?? (f.q ? "relevance" : "newest");
  let where = await buildDealWhere(f, opts.area, now);

  let ordered: string[] | null = null;
  if (f.q) {
    const ids = await searchDealIds(f.q);
    where = { AND: [where, { id: { in: ids } }] };
    if (sort === "relevance") {
      const allowed = new Set((await db.deal.findMany({ where, select: { id: true } })).map((d) => d.id));
      ordered = ids.filter((id) => allowed.has(id));
    }
  }

  let rows: CardRow[];
  let total: number;
  if (ordered) {
    total = ordered.length;
    const pageIds = ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const found = await db.deal.findMany({ where: { id: { in: pageIds } }, select: cardSelect });
    const byId = new Map(found.map((r) => [r.id, r]));
    rows = pageIds.map((id) => byId.get(id)).filter((r): r is CardRow => Boolean(r));
  } else {
    [rows, total] = await withRetry(() =>
      Promise.all([
        db.deal.findMany({ where, orderBy: orderBy(sort === "relevance" ? "newest" : sort), skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: cardSelect }),
        db.deal.count({ where }),
      ]),
    );
  }

  const items = rows.map((r) => toCard(r, opts.area?.center));
  if (opts.viewerId) await markSaved(items, opts.viewerId);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), sort };
}

export async function markSaved(items: DealCard[], userId: string) {
  if (items.length === 0) return;
  const saved = await db.savedDeal.findMany({ where: { userId, dealId: { in: items.map((i) => i.id) } }, select: { dealId: true } });
  const set = new Set(saved.map((s) => s.dealId));
  for (const i of items) i.saved = set.has(i.id);
}

/* ---------------- Home sections ---------------- */

/**
 * Local deals near a point. Widens the radius (25 → 50 → 100 mi) until at least
 * `min` deals are found, then orders by distance (freshness breaks ties).
 */
export async function nearbyDeals(center: LatLng & { city?: string; region?: string | null }, opts: { limit?: number; min?: number; now?: Date } = {}) {
  const limit = opts.limit ?? 12;
  const min = opts.min ?? 4;
  const now = opts.now ?? new Date();
  let found: DealCard[] = [];
  let radius: number = RADIUS_STEPS_MI[0];
  for (const r of RADIUS_STEPS_MI) {
    radius = r;
    const rows = await db.deal.findMany({
      where: { AND: [publicDealWhere(now), localInArea({ center, radiusMiles: r, city: center.city, region: center.region })] },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 200,
      select: cardSelect,
    });
    found = rows
      .map((row) => toCard(row, center))
      .filter((c) => c.distanceMiles === undefined || c.distanceMiles <= r);
    if (found.length >= min) break;
  }
  found.sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity));
  return { radiusMiles: radius, items: found.slice(0, limit) };
}

export async function sectionDeals(sort: Sort, area: NearArea | null, limit = 12, now = new Date()): Promise<DealCard[]> {
  const where = await buildDealWhere({}, area, now);
  const rows = await db.deal.findMany({ where, orderBy: orderBy(sort), take: limit, select: cardSelect });
  return rows.map((r) => toCard(r, area?.center));
}

/** Live public deals and shops that have at least one live deal: real numbers for the home hero. */
export async function liveCounts(now = new Date()): Promise<{ deals: number; shops: number }> {
  const [deals, shops] = await Promise.all([
    db.deal.count({ where: publicDealWhere(now) }),
    db.channel.count({ where: { status: "ACTIVE", deletedAt: null, activeDealCount: { gt: 0 } } }),
  ]);
  return { deals, shops };
}

export async function recentlyViewed(userId: string, limit = 12, now = new Date()): Promise<DealCard[]> {
  const rows = await db.dealViewHistory.findMany({
    where: { userId, deal: publicDealWhere(now) },
    orderBy: { viewedAt: "desc" },
    take: limit,
    select: { deal: { select: cardSelect } },
  });
  return rows.map((r) => toCard(r.deal));
}

/* ---------------- Detail ---------------- */

const detailSelect = {
  ...cardSelect,
  description: true,
  itemName: true,
  terms: true,
  couponCode: true,
  availability: true,
  startsAt: true,
  status: true,
  isHiddenPendingReview: true,
  deletedAt: true,
  contactPhoneE164: true,
  externalUrl: true,
  affiliateUrl: true,
  saveCount: true,
  channelId: true,
  images: { orderBy: { sortOrder: "asc" }, take: 10, select: { altText: true, asset: { select: { variants: true } } } },
  address: { select: { ...addressSelect, line1: true, postalCode: true, countryCode: true } },
  category: { select: { slug: true, name: true, icon: true, parent: { select: { slug: true, name: true, icon: true } } } },
  channel: {
    select: {
      handle: true,
      name: true,
      avatarKey: true,
      verificationStatus: true,
      status: true,
      deletedAt: true,
      kind: true,
      createdAt: true,
      followerCount: true,
      phoneE164: true,
      whatsappE164: true,
      publicEmail: true,
      showAddress: true,
      address: { select: { ...addressSelect, line1: true, postalCode: true, countryCode: true } },
    },
  },
} satisfies Prisma.DealSelect;

/**
 * Public deal by short id. Expired deals are still returned (flagged) so their
 * page can explain and point to similar deals; removed/hidden/unpublished are not.
 */
export async function getPublicDeal(shortId: string, now = new Date()): Promise<(DealDetail & { slug: string }) | null> {
  const d = await withRetry(() => db.deal.findUnique({ where: { shortId }, select: detailSelect }));
  if (!d || d.deletedAt || d.isHiddenPendingReview) return null;
  if (d.channel.status !== "ACTIVE" || d.channel.deletedAt) return null;
  if (!["PUBLISHED", "EXPIRED"].includes(d.status)) return null;
  if (d.startsAt && d.startsAt > now) return null;
  const expired = d.status === "EXPIRED" || (d.expiresAt !== null && d.expiresAt <= now);

  const card = toCard(d as unknown as CardRow);
  // A channel's street address is only public when the channel opted in (individuals often sell from home).
  const channelAddr = d.channel.address && !d.channel.showAddress ? { ...d.channel.address, line1: null, postalCode: null } : d.channel.address;
  const addr = d.address ?? channelAddr;
  const images = d.images
    .map((i) => ({ url: variantUrl(i.asset.variants, "full"), alt: i.altText ?? d.title }))
    .filter((i): i is { url: string; alt: string } => Boolean(i.url));
  return {
    ...card,
    slug: d.slug,
    description: d.description,
    itemName: d.itemName,
    terms: d.terms,
    couponCode: d.couponCode,
    availability: d.availability,
    startsAt: d.startsAt?.toISOString() ?? null,
    expired,
    hasContact: Boolean(d.contactPhoneE164 || d.channel.phoneE164 || d.channel.whatsappE164 || d.channel.publicEmail),
    hasOutboundLink: Boolean(d.redemptionMethod === "AFFILIATE_LINK" ? d.affiliateUrl : d.externalUrl),
    address: !card.isOnline && addr ? { line1: addr.line1, city: addr.city, region: addr.region, postalCode: addr.postalCode, countryCode: addr.countryCode } : null,
    images,
    categoryParent: d.category.parent ? { slug: d.category.parent.slug, name: d.category.parent.name } : null,
    channelId: d.channelId,
    channelSince: d.channel.createdAt.toISOString(),
    channelKind: d.channel.kind,
    channelFollowers: d.channel.followerCount,
    saveCount: d.saveCount,
  };
}

/** Same category (then its parent), near the viewer when known; never the deal itself. */
export async function similarDeals(deal: { id: string; category: { slug: string }; categoryParent: { slug: string } | null }, area: NearArea | null, limit = 8) {
  const take = async (slug: string, exclude: string[]) => {
    const where = await buildDealWhere({ category: slug }, area);
    const rows = await db.deal.findMany({ where: { AND: [where, { id: { notIn: exclude } }] }, orderBy: orderBy("trending"), take: limit, select: cardSelect });
    return rows.map((r) => toCard(r, area?.center));
  };
  const first = await take(deal.category.slug, [deal.id]);
  if (first.length >= limit || !deal.categoryParent) return first;
  const more = await take(deal.categoryParent.slug, [deal.id, ...first.map((d) => d.id)]);
  return [...first, ...more].slice(0, limit);
}

export async function moreFromChannel(channelId: string, excludeId: string, limit = 8, now = new Date()) {
  const rows = await db.deal.findMany({
    where: { AND: [publicDealWhere(now), { channelId, id: { not: excludeId } }] },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: limit,
    select: cardSelect,
  });
  return rows.map((r) => toCard(r));
}

/** Public, current deals for the sitemap. */
/** Deals per sitemap file (search engines accept up to 50,000 URLs per file). */
export const SITEMAP_DEALS_PER_FILE = 40_000;

/** One sitemap file of live deals. Ordered by id so a file's contents stay put as new deals arrive. */
export async function sitemapDeals(file = 0) {
  return db.deal.findMany({
    where: publicDealWhere(),
    select: { slug: true, shortId: true, updatedAt: true },
    orderBy: { id: "asc" },
    skip: file * SITEMAP_DEALS_PER_FILE,
    take: SITEMAP_DEALS_PER_FILE,
  });
}

/** How many deal sitemap files there are (at least one, so the URL always exists). */
export async function sitemapDealFileCount() {
  const live = await db.deal.count({ where: publicDealWhere() });
  return Math.max(1, Math.ceil(live / SITEMAP_DEALS_PER_FILE));
}

/* ---------------- Dashboard lists ---------------- */

/** Visible to the saver even after expiry; removed/hidden deals drop out. */
const stillListed: Prisma.DealWhereInput = { deletedAt: null, isHiddenPendingReview: false, status: { in: ["PUBLISHED", "EXPIRED"] }, channel: { status: "ACTIVE", deletedAt: null } };

export async function savedDealsPage(userId: string, page = 1) {
  const where = { userId, deal: stillListed };
  const [rows, total] = await Promise.all([
    db.savedDeal.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: { deal: { select: cardSelect } } }),
    db.savedDeal.count({ where }),
  ]);
  return { items: rows.map((r) => ({ ...toCard(r.deal), saved: true })), total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), now: Date.now() };
}

export async function historyPage(userId: string, page = 1) {
  const where = { userId, deal: stillListed };
  const [rows, total] = await Promise.all([
    db.dealViewHistory.findMany({ where, orderBy: { viewedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: { viewedAt: true, deal: { select: cardSelect } } }),
    db.dealViewHistory.count({ where }),
  ]);
  const items = rows.map((r) => ({ ...toCard(r.deal), viewedAt: r.viewedAt.toISOString() }));
  await markSaved(items, userId);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), now: Date.now() };
}
