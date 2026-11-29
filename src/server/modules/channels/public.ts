import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { boundingBox, distanceMiles, type LatLng } from "@/lib/geo";
import { AppError } from "@/lib/errors";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { recordEvents, requestContext } from "@/server/modules/analytics/events";
import { cardSelect, markSaved, toCard, type NearArea } from "@/server/modules/deals/queries";
import { notify } from "@/server/modules/notifications/service";
import { publicUrl } from "@/server/storage/r2";
import { parseSocial } from "./manage";

/* Public side of channels: profile pages, directory, follow. */

const publicChannelWhere = { status: "ACTIVE", deletedAt: null } satisfies Prisma.ChannelWhereInput;

const profileSelect = {
  id: true,
  handle: true,
  name: true,
  kind: true,
  description: true,
  avatarKey: true,
  coverKey: true,
  websiteUrl: true,
  publicEmail: true,
  phoneE164: true,
  whatsappE164: true,
  socialLinks: true,
  showAddress: true,
  verificationStatus: true,
  followerCount: true,
  likeCount: true,
  createdAt: true,
  category: { select: { slug: true, name: true, icon: true } },
  address: { select: { line1: true, city: true, region: true, postalCode: true, countryCode: true, latitude: true, longitude: true } },
} satisfies Prisma.ChannelSelect;

export type PublicChannel = {
  id: string;
  handle: string;
  name: string;
  kind: "INDIVIDUAL" | "BUSINESS";
  description: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  websiteUrl: string | null;
  hasContact: boolean;
  social: ReturnType<typeof parseSocial>;
  verified: boolean;
  followerCount: number;
  likeCount: number;
  activeDealCount: number;
  totalDealCount: number;
  createdAt: string;
  category: { slug: string; name: string; icon: string | null } | null;
  location: { line1: string | null; city: string; region: string | null; postalCode: string | null; countryCode: string } | null;
  coords: LatLng | null;
};

/**
 * Channel profile by handle (or a previous handle → { redirectTo }).
 * Shared across visitors; invalidated by tag `channel:<handle>` on every edit.
 */
export async function getPublicChannel(rawHandle: string): Promise<PublicChannel | { redirectTo: string } | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const handle = rawHandle.toLowerCase();
  cacheTag("channels", `channel:${handle}`);
  if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(handle)) return null;
  const c = await db.channel.findFirst({ where: { handle, ...publicChannelWhere }, select: profileSelect });
  if (!c) {
    const alias = await db.channelHandleAlias.findUnique({ where: { handle }, select: { channel: { select: { handle: true, status: true, deletedAt: true } } } });
    return alias && alias.channel.status === "ACTIVE" && !alias.channel.deletedAt ? { redirectTo: alias.channel.handle } : null;
  }
  const now = new Date();
  const [active, total] = await Promise.all([
    db.deal.count({ where: { AND: [publicDealWhere(now), { channelId: c.id }] } }),
    db.deal.count({ where: { channelId: c.id, deletedAt: null, isHiddenPendingReview: false, status: { in: ["PUBLISHED", "EXPIRED"] } } }),
  ]);
  const addr = c.address;
  return {
    id: c.id,
    handle: c.handle,
    name: c.name,
    kind: c.kind,
    description: c.description,
    avatarUrl: c.avatarKey ? publicUrl(c.avatarKey) : null,
    coverUrl: c.coverKey ? publicUrl(c.coverKey) : null,
    websiteUrl: c.websiteUrl,
    hasContact: Boolean(c.publicEmail || c.phoneE164 || c.whatsappE164),
    social: parseSocial(c.socialLinks),
    verified: c.verificationStatus === "VERIFIED",
    followerCount: c.followerCount,
    likeCount: c.likeCount,
    activeDealCount: active,
    totalDealCount: total,
    createdAt: c.createdAt.toISOString(),
    category: c.category,
    // Street address only when the owner chose to show it (see docs/SECURITY.md § Seller privacy).
    location: addr ? { line1: c.showAddress ? addr.line1 : null, city: addr.city, region: addr.region, postalCode: c.showAddress ? addr.postalCode : null, countryCode: addr.countryCode } : null,
    coords:
      addr?.latitude != null && addr.longitude != null
        ? c.showAddress
          ? { lat: Number(addr.latitude), lng: Number(addr.longitude) }
          : { lat: Math.round(Number(addr.latitude) * 100) / 100, lng: Math.round(Number(addr.longitude) * 100) / 100 }
        : null,
  };
}

export const isRedirect = (v: unknown): v is { redirectTo: string } => Boolean(v && typeof v === "object" && "redirectTo" in v);

export type ChannelDealsTab = "active" | "ended";

export async function channelDeals(channelId: string, tab: ChannelDealsTab, opts: { page?: number; viewerId?: string | null; origin?: LatLng | null; pageSize?: number } = {}) {
  const now = new Date();
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 24;
  const where: Prisma.DealWhereInput =
    tab === "active"
      ? { AND: [publicDealWhere(now), { channelId }] }
      : {
          channelId,
          deletedAt: null,
          isHiddenPendingReview: false,
          OR: [{ status: "EXPIRED" }, { status: "PUBLISHED", expiresAt: { lte: now } }],
          publishedAt: { gte: new Date(now.getTime() - 180 * 86_400_000) }, // ended in the last ~6 months
        };
  const [rows, total] = await Promise.all([
    db.deal.findMany({ where, orderBy: tab === "active" ? [{ publishedAt: "desc" }, { id: "desc" }] : [{ expiresAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize, select: cardSelect }),
    db.deal.count({ where }),
  ]);
  const items = rows.map((r) => toCard(r, opts.origin));
  if (opts.viewerId) await markSaved(items, opts.viewerId);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** "Featured": the channel's best-performing live deals right now. */
export async function featuredDeals(channelId: string, limit = 4, viewerId?: string | null) {
  const rows = await db.deal.findMany({
    where: { AND: [publicDealWhere(), { channelId }] },
    orderBy: [{ trendingScore: "desc" }, { saveCount: "desc" }, { publishedAt: "desc" }],
    take: limit,
    select: cardSelect,
  });
  const items = rows.map((r) => toCard(r));
  if (viewerId) await markSaved(items, viewerId);
  return items;
}

/* ---------------- Contact reveal ---------------- */

export async function revealChannelContact(handle: string) {
  const c = await db.channel.findFirst({ where: { handle: handle.toLowerCase(), ...publicChannelWhere }, select: { name: true, phoneE164: true, whatsappE164: true, publicEmail: true } });
  if (!c || !(c.phoneE164 || c.whatsappE164 || c.publicEmail)) throw new AppError("NOT_FOUND", "This seller hasn't shared contact details.");
  return { phone: c.phoneE164, whatsapp: c.whatsappE164, email: c.publicEmail, channelName: c.name };
}

/* ---------------- Follow ---------------- */

export async function isFollowing(userId: string, channelId: string) {
  return (await db.follow.count({ where: { userId, channelId } })) > 0;
}

/**
 * Idempotent follow/unfollow. Counters change only when a row is really
 * added/removed; the owner is notified once per follower (re-follows don't re-notify).
 */
export async function setFollow(userId: string, channelId: string, follow: boolean, h?: Headers): Promise<{ following: boolean; followerCount: number }> {
  const channel = await db.channel.findFirst({ where: { id: channelId, ...publicChannelWhere }, select: { id: true, ownerId: true, handle: true, name: true } });
  if (!channel) throw new AppError("NOT_FOUND", "This channel isn't available.");
  if (channel.ownerId === userId) throw new AppError("VALIDATION", "You can't follow your own channel.");

  const result = await db.$transaction(async (tx) => {
    let changed: boolean;
    if (follow) {
      changed = (await tx.follow.createMany({ data: [{ userId, channelId }], skipDuplicates: true })).count > 0;
    } else {
      changed = (await tx.follow.deleteMany({ where: { userId, channelId } })).count > 0;
    }
    const c = changed
      ? await tx.channel.update({ where: { id: channelId }, data: { followerCount: { [follow ? "increment" : "decrement"]: 1 } }, select: { followerCount: true } })
      : await tx.channel.findUniqueOrThrow({ where: { id: channelId }, select: { followerCount: true } });
    return { changed, followerCount: Math.max(0, c.followerCount) };
  });

  if (result.changed) {
    if (h) {
      const ctx = requestContext(h, userId, h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "0.0.0.0");
      if (ctx) await recordEvents([{ ...ctx, type: follow ? "FOLLOW" : "UNFOLLOW", channelId }]).catch(() => undefined);
    }
    if (follow) {
      const follower = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
      await notify({
        userId: channel.ownerId,
        type: "NEW_FOLLOWER",
        title: `${follower?.name?.split(" ")[0] || "Someone"} followed @${channel.handle}`,
        body: `You have ${result.followerCount.toLocaleString("en-US")} follower${result.followerCount === 1 ? "" : "s"}. They'll hear about your new deals.`,
        href: "/business/followers",
        dedupeKey: `follow:${channelId}:${userId}`,
      }).catch((e) => console.error("[follow] notify", e));
    }
  }
  return { following: follow, followerCount: result.followerCount };
}

/* ---------------- Like ---------------- */

export async function isLiked(userId: string, channelId: string) {
  return (await db.channelLike.count({ where: { userId, channelId } })) > 0;
}

/**
 * Idempotent like/unlike (a public thumbs-up, separate from Follow). The counter changes only
 * when a row is really added/removed. No notification: likes are lightweight.
 */
export async function setLike(userId: string, channelId: string, like: boolean): Promise<{ liked: boolean; likeCount: number }> {
  const channel = await db.channel.findFirst({ where: { id: channelId, ...publicChannelWhere }, select: { ownerId: true } });
  if (!channel) throw new AppError("NOT_FOUND", "This channel isn't available.");
  if (channel.ownerId === userId) throw new AppError("VALIDATION", "You can't like your own channel.");

  const likeCount = await db.$transaction(async (tx) => {
    const changed = like
      ? (await tx.channelLike.createMany({ data: [{ userId, channelId }], skipDuplicates: true })).count > 0
      : (await tx.channelLike.deleteMany({ where: { userId, channelId } })).count > 0;
    const c = changed
      ? await tx.channel.update({ where: { id: channelId }, data: { likeCount: { [like ? "increment" : "decrement"]: 1 } }, select: { likeCount: true } })
      : await tx.channel.findUniqueOrThrow({ where: { id: channelId }, select: { likeCount: true } });
    return Math.max(0, c.likeCount);
  });
  return { liked: like, likeCount };
}

/* ---------------- Directory ---------------- */

export type ChannelCard = {
  id: string;
  handle: string;
  name: string;
  kind: "INDIVIDUAL" | "BUSINESS";
  avatarUrl: string | null;
  coverUrl: string | null;
  verified: boolean;
  followerCount: number;
  activeDealCount: number;
  category: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  isOnline: boolean;
  distanceMiles?: number;
  following?: boolean;
};

const cardChannelSelect = {
  id: true,
  handle: true,
  name: true,
  kind: true,
  avatarKey: true,
  coverKey: true,
  verificationStatus: true,
  followerCount: true,
  activeDealCount: true,
  category: { select: { name: true } },
  address: { select: { city: true, region: true, countryCode: true, latitude: true, longitude: true } },
} satisfies Prisma.ChannelSelect;

function toChannelCard(c: Prisma.ChannelGetPayload<{ select: typeof cardChannelSelect }>, origin?: LatLng | null): ChannelCard {
  const coords = c.address?.latitude != null && c.address.longitude != null ? { lat: Math.round(Number(c.address.latitude) * 100) / 100, lng: Math.round(Number(c.address.longitude) * 100) / 100 } : null;
  return {
    id: c.id,
    handle: c.handle,
    name: c.name,
    kind: c.kind,
    avatarUrl: c.avatarKey ? publicUrl(c.avatarKey) : null,
    coverUrl: c.coverKey ? publicUrl(c.coverKey) : null,
    verified: c.verificationStatus === "VERIFIED",
    followerCount: c.followerCount,
    activeDealCount: c.activeDealCount,
    category: c.category?.name ?? null,
    city: c.address?.city ?? null,
    region: c.address?.region ?? null,
    countryCode: c.address?.countryCode ?? null,
    isOnline: !c.address,
    distanceMiles: origin && coords ? distanceMiles(origin, coords) : undefined,
  };
}

export type ChannelDirectoryQuery = { q?: string; category?: string; sort?: "popular" | "new" | "near"; verified?: boolean; page?: number };

export async function listChannels(query: ChannelDirectoryQuery, opts: { area: NearArea | null; viewerId?: string | null; pageSize?: number }) {
  const pageSize = opts.pageSize ?? 24;
  const page = query.page ?? 1;
  const and: Prisma.ChannelWhereInput[] = [publicChannelWhere];
  if (query.q) {
    const q = query.q.trim().slice(0, 60);
    and.push({ OR: [{ name: { contains: q, mode: "insensitive" } }, { handle: { contains: q.toLowerCase().replace(/^@/, "") } }, { description: { contains: q, mode: "insensitive" } }] });
  }
  if (query.category) {
    const cat = await db.category.findFirst({ where: { slug: query.category, isActive: true }, select: { id: true, children: { select: { id: true } } } });
    and.push({ categoryId: { in: cat ? [cat.id, ...cat.children.map((c) => c.id)] : ["__none__"] } });
  }
  if (query.verified) and.push({ verificationStatus: "VERIFIED" });
  const sort = query.sort ?? (opts.area ? "near" : "popular");
  if (sort === "near" && opts.area) {
    const b = boundingBox(opts.area.center, opts.area.radiusMiles);
    and.push({ address: { latitude: { gte: b.minLat, lte: b.maxLat }, longitude: { gte: b.minLng, lte: b.maxLng } } });
  }
  const where = { AND: and };

  let items: ChannelCard[];
  let total: number;
  if (sort === "near" && opts.area) {
    // Bounded by the radius, so sorting in memory is fine (cap 1000).
    const rows = await db.channel.findMany({ where, select: cardChannelSelect, take: 1000 });
    const all = rows.map((r) => toChannelCard(r, opts.area?.center)).filter((c) => c.distanceMiles === undefined || c.distanceMiles <= (opts.area?.radiusMiles ?? Infinity));
    all.sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity) || b.followerCount - a.followerCount);
    total = all.length;
    items = all.slice((page - 1) * pageSize, page * pageSize);
  } else {
    const orderBy: Prisma.ChannelOrderByWithRelationInput[] = sort === "new" ? [{ createdAt: "desc" }] : [{ followerCount: "desc" }, { activeDealCount: "desc" }, { createdAt: "desc" }];
    const [rows, count] = await Promise.all([db.channel.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, select: cardChannelSelect }), db.channel.count({ where })]);
    items = rows.map((r) => toChannelCard(r, opts.area?.center));
    total = count;
  }
  if (opts.viewerId) await markFollowing(items, opts.viewerId);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)), sort };
}

export async function markFollowing(items: ChannelCard[], userId: string) {
  if (!items.length) return;
  const rows = await db.follow.findMany({ where: { userId, channelId: { in: items.map((i) => i.id) } }, select: { channelId: true } });
  const set = new Set(rows.map((r) => r.channelId));
  for (const i of items) i.following = set.has(i.id);
}

/* ---------------- Viewer's follows ---------------- */

export async function followingPage(userId: string, page = 1, pageSize = 30) {
  const where = { userId, channel: publicChannelWhere };
  const [rows, total] = await Promise.all([
    db.follow.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { channel: { select: cardChannelSelect } } }),
    db.follow.count({ where }),
  ]);
  return { items: rows.map((r) => ({ ...toChannelCard(r.channel), following: true })), total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Latest live deals from channels the viewer follows (home "From channels you follow"). */
export async function followedDeals(userId: string, limit = 12) {
  const rows = await db.deal.findMany({
    where: { AND: [publicDealWhere(), { channel: { followers: { some: { userId } } } }] },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: limit,
    select: cardSelect,
  });
  const items = rows.map((r) => toCard(r));
  await markSaved(items, userId);
  return items;
}

export async function sitemapChannels(limit = 20_000) {
  return db.channel.findMany({
    where: { ...publicChannelWhere, deals: { some: { status: { in: ["PUBLISHED", "EXPIRED"] }, deletedAt: null } } },
    select: { handle: true, updatedAt: true },
    orderBy: { followerCount: "desc" },
    take: limit,
  });
}

export async function isChannelOwner(userId: string, channelId: string) {
  return (await db.channel.count({ where: { id: channelId, ownerId: userId } })) > 0;
}
