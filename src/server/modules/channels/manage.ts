import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { normalizeHandle } from "@/lib/slug";
import { HANDLE_CHANGE_COOLDOWN_DAYS, SOCIAL_PLATFORMS, type SocialPlatform, type channelContactSchema, type channelLocationSchema, type channelProfileSchema } from "@/lib/validation/channel";
import type { z } from "zod";
import type { Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { addressFromInput } from "@/server/modules/geo/address";
import { matchCityByName, toCityOption, type CityOption } from "@/server/modules/geo/cities";
import { claimAsset, releaseByVariantKey } from "@/server/modules/media/service";
import { publicUrl } from "@/server/storage/r2";

/*
 * Channel management for its owner (business dashboard → Channel settings).
 * Every mutation: owner-only (ownerId filter), ACTIVE channels only, audited,
 * and invalidates cached public pages that show channel info.
 */

export type SocialLinks = Partial<Record<SocialPlatform, string>>;

const editableSelect = {
  id: true,
  handle: true,
  name: true,
  kind: true,
  description: true,
  categoryId: true,
  avatarKey: true,
  coverKey: true,
  websiteUrl: true,
  publicEmail: true,
  phoneE164: true,
  whatsappE164: true,
  socialLinks: true,
  showAddress: true,
  status: true,
  verificationStatus: true,
  trustLevel: true,
  followerCount: true,
  activeDealCount: true,
  handleChangedAt: true,
  createdAt: true,
  address: {
    select: {
      line1: true,
      city: true,
      region: true,
      postalCode: true,
      countryCode: true,
      latitude: true,
      longitude: true,
      cityId: true,
      cityRef: { select: { id: true, name: true, countryCode: true, admin1Code: true, admin1Name: true, latitude: true, longitude: true, timezone: true } },
    },
  },
  category: { select: { name: true } },
} satisfies Prisma.ChannelSelect;

export async function getEditableChannel(ownerId: string) {
  const c = await db.channel.findFirst({ where: { ownerId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: editableSelect });
  if (!c) return null;
  const a = c.address;
  return {
    ...c,
    city: a?.cityRef ? toCityOption(a.cityRef) : null,
    pin: a?.latitude != null && a.longitude != null ? { lat: Number(a.latitude), lng: Number(a.longitude) } : null,
    avatarUrl: c.avatarKey ? publicUrl(c.avatarKey) : null,
    coverUrl: c.coverKey ? publicUrl(c.coverKey) : null,
    socialLinks: parseSocial(c.socialLinks),
    nextHandleChangeAt: c.handleChangedAt ? new Date(c.handleChangedAt.getTime() + HANDLE_CHANGE_COOLDOWN_DAYS * 86_400_000) : null,
    handleLocked: c.handleChangedAt ? Date.now() - c.handleChangedAt.getTime() < HANDLE_CHANGE_COOLDOWN_DAYS * 86_400_000 : false,
  };
}
export type EditableChannel = NonNullable<Awaited<ReturnType<typeof getEditableChannel>>>;

/** The city to pre-select in Channel settings. Older channels typed their city: use the match when there is exactly one. */
export async function settingsCityChoice(c: EditableChannel): Promise<CityOption | null> {
  if (c.city || !c.address) return c.city;
  return matchCityByName(c.address.countryCode, c.address.city, c.address.region);
}

export function parseSocial(raw: unknown): SocialLinks {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: SocialLinks = {};
  for (const p of Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]) {
    const v = (raw as Record<string, unknown>)[p];
    if (typeof v === "string" && v.startsWith("https://")) out[p] = v;
  }
  return out;
}

async function ownActiveChannel(actor: Actor, channelId: string) {
  const c = await db.channel.findFirst({ where: { id: channelId, ownerId: actor.id, deletedAt: null }, select: { id: true, handle: true, status: true } });
  if (!c) throw new AppError("NOT_FOUND");
  if (c.status !== "ACTIVE") throw new AppError("ACCOUNT_SUSPENDED", "This channel is suspended. Contact support.");
  return c;
}

/**
 * Public pages cache channel info (deal pages show the seller card). Inside a
 * Server Action, updateTag() expires immediately (read-your-own-writes);
 * elsewhere fall back to stale-while-revalidate.
 */
function invalidate(handle: string) {
  for (const tag of [`channel:${handle}`, "channels", "deals"]) {
    try {
      updateTag(tag);
    } catch {
      try {
        revalidateTag(tag, "max");
      } catch {
        // No cache scope (scripts/tests): nothing to invalidate.
      }
    }
  }
}

function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k];
      a[k] = after[k];
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

export async function updateChannelProfile(actor: Actor, channelId: string, input: z.output<typeof channelProfileSchema>) {
  const c = await ownActiveChannel(actor, channelId);
  const category = await db.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
  if (!category) throw new AppError("VALIDATION", "Choose a category", { fieldErrors: { categoryId: ["Choose a category"] } });
  const before = await db.channel.findUniqueOrThrow({ where: { id: c.id }, select: { name: true, kind: true, categoryId: true, description: true } });
  const next = { name: input.name, kind: input.kind, categoryId: category.id, description: input.description || null };
  const d = diff(before, next);
  if (!d.changed) return { changed: false };
  await db.$transaction(async (tx) => {
    await tx.channel.update({ where: { id: c.id }, data: next });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.update_profile", entityType: "Channel", entityId: c.id, before: d.before, after: d.after }, tx);
  });
  invalidate(c.handle);
  return { changed: true };
}

export async function updateChannelContact(actor: Actor, channelId: string, input: z.output<typeof channelContactSchema>) {
  const c = await ownActiveChannel(actor, channelId);
  const social: SocialLinks = {};
  for (const [k, v] of Object.entries(input.social)) if (v) social[k as SocialPlatform] = v;
  const before = await db.channel.findUniqueOrThrow({ where: { id: c.id }, select: { websiteUrl: true, publicEmail: true, phoneE164: true, whatsappE164: true, socialLinks: true } });
  const next = { websiteUrl: input.websiteUrl, publicEmail: input.publicEmail, phoneE164: input.phone, whatsappE164: input.whatsapp, socialLinks: social };
  const d = diff({ ...before, socialLinks: parseSocial(before.socialLinks) }, next);
  if (!d.changed) return { changed: false };
  await db.$transaction(async (tx) => {
    await tx.channel.update({ where: { id: c.id }, data: { ...next, socialLinks: Object.keys(social).length ? social : Prisma.DbNull } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.update_contact", entityType: "Channel", entityId: c.id, before: d.before, after: d.after }, tx);
  });
  invalidate(c.handle);
  return { changed: true };
}

export async function updateChannelLocation(actor: Actor, channelId: string, input: z.output<typeof channelLocationSchema>) {
  const c = await ownActiveChannel(actor, channelId);
  const pin = input.latitude !== null && input.longitude !== null ? { lat: input.latitude, lng: input.longitude } : null;
  const { data: address, source } = await addressFromInput({ ...input, pin });
  const data = { line1: input.line1 || null, ...address };
  await db.$transaction(async (tx) => {
    const current = await tx.channel.findUniqueOrThrow({ where: { id: c.id }, select: { addressId: true, showAddress: true, address: { select: { line1: true, city: true, region: true, postalCode: true, countryCode: true } } } });
    if (current.addressId) await tx.address.update({ where: { id: current.addressId }, data });
    else {
      const a = await tx.address.create({ data });
      await tx.channel.update({ where: { id: c.id }, data: { addressId: a.id } });
    }
    await tx.channel.update({ where: { id: c.id }, data: { showAddress: input.showAddress } });
    await writeAudit(
      { actorId: actor.id, actorRole: actor.platformRole, action: "channel.update_location", entityType: "Channel", entityId: c.id, before: { ...current.address, showAddress: current.showAddress }, after: { ...data, latitude: undefined, longitude: undefined, showAddress: input.showAddress } },
      tx,
    );
  });
  invalidate(c.handle);
  return { geocoded: data.latitude !== null, pinned: source === "pin" };
}

/** Attach an uploaded avatar/cover (or remove it with assetId = null). The old image is deleted. */
export async function setChannelImage(actor: Actor, channelId: string, which: "avatar" | "cover", assetId: string | null) {
  const c = await ownActiveChannel(actor, channelId);
  const field = which === "avatar" ? "avatarKey" : "coverKey";
  const current = await db.channel.findUniqueOrThrow({ where: { id: c.id }, select: { avatarKey: true, coverKey: true } });
  let key: string | null = null;
  if (assetId) {
    const variants = await claimAsset(actor.id, assetId, which === "avatar" ? "CHANNEL_AVATAR" : "CHANNEL_COVER");
    // Avatar: 256px "card" (thumb/full derive from it). Cover: 2048px "full".
    key = (which === "avatar" ? variants.card : variants.full) ?? null;
    if (!key) throw new AppError("VALIDATION", "That image couldn't be processed. Try another.");
  }
  await db.$transaction(async (tx) => {
    await tx.channel.update({ where: { id: c.id }, data: { [field]: key } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: `channel.${which}_${key ? "set" : "remove"}`, entityType: "Channel", entityId: c.id, before: { [field]: current[field] }, after: { [field]: key } }, tx);
  });
  await releaseByVariantKey(current[field]);
  invalidate(c.handle);
  return { url: key ? publicUrl(key) : null };
}

/**
 * Change the public handle. The old handle becomes an alias that redirects and
 * stays reserved for this channel. Limited to once every 30 days.
 */
export async function changeHandle(actor: Actor, channelId: string, rawHandle: string, now = new Date()) {
  const c = await ownActiveChannel(actor, channelId);
  const handle = normalizeHandle(rawHandle);
  if (!handle) throw new AppError("VALIDATION", "Invalid handle", { fieldErrors: { handle: ["3–30 characters: lowercase letters, numbers and underscores"] } });
  if (handle === c.handle) return { handle };
  const full = await db.channel.findUniqueOrThrow({ where: { id: c.id }, select: { handleChangedAt: true } });
  if (full.handleChangedAt && now.getTime() - full.handleChangedAt.getTime() < HANDLE_CHANGE_COOLDOWN_DAYS * 86_400_000) {
    const next = new Date(full.handleChangedAt.getTime() + HANDLE_CHANGE_COOLDOWN_DAYS * 86_400_000);
    throw new AppError("CONFLICT", `You can change your handle again on ${next.toLocaleDateString("en-US", { month: "long", day: "numeric" })}.`, { fieldErrors: { handle: ["Handle changed recently"] } });
  }
  try {
    await db.$transaction(async (tx) => {
      const alias = await tx.channelHandleAlias.findUnique({ where: { handle } });
      if (alias && alias.channelId !== c.id) throw new AppError("CONFLICT", "That handle is taken.", { fieldErrors: { handle: ["That handle is taken"] } });
      if (alias) await tx.channelHandleAlias.delete({ where: { handle } }); // reclaiming one of our own old handles
      await tx.channelHandleAlias.create({ data: { handle: c.handle, channelId: c.id } });
      await tx.channel.update({ where: { id: c.id }, data: { handle, handleChangedAt: now } });
      await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.change_handle", entityType: "Channel", entityId: c.id, before: { handle: c.handle }, after: { handle } }, tx);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new AppError("CONFLICT", "That handle is taken.", { fieldErrors: { handle: ["That handle is taken"] } });
    }
    throw e;
  }
  invalidate(c.handle);
  invalidate(handle);
  return { handle };
}

/* ---------------- Setup checklist & dashboard ---------------- */

export function setupChecklist(c: Pick<EditableChannel, "avatarKey" | "coverKey" | "description" | "websiteUrl" | "publicEmail" | "phoneE164" | "whatsappE164" | "address" | "activeDealCount">) {
  const items = [
    { id: "avatar", label: "Add a profile picture", done: Boolean(c.avatarKey), href: "/business/channel-settings#images" },
    { id: "cover", label: "Add a cover image", done: Boolean(c.coverKey), href: "/business/channel-settings#images" },
    { id: "about", label: "Describe what you offer", done: Boolean(c.description && c.description.length >= 30), href: "/business/channel-settings#profile" },
    { id: "contact", label: "Add a way to reach you", done: Boolean(c.websiteUrl || c.publicEmail || c.phoneE164 || c.whatsappE164), href: "/business/channel-settings#contact" },
    { id: "location", label: "Pin your location", done: Boolean(c.address?.latitude != null), href: "/business/channel-settings#location" },
  ];
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

export async function channelOverview(channelId: string, now = new Date()) {
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const counts = async (from: Date, to: Date) => {
    const rows = await db.analyticsEvent.groupBy({ by: ["type"], where: { channelId, createdAt: { gte: from, lt: to } }, _count: { _all: true } });
    const get = (...types: string[]) => rows.filter((r) => types.includes(r.type)).reduce((n, r) => n + r._count._all, 0);
    return { impressions: get("IMPRESSION"), views: get("VIEW"), clicks: get("OUTBOUND_CLICK", "AFFILIATE_CLICK", "CONTACT_CLICK", "DIRECTIONS_CLICK", "COUPON_COPY"), saves: get("SAVE") };
  };
  const [current, previous, followersNow, followersPrev, topDeals, recentFollowers, dealsByStatus] = await Promise.all([
    counts(since(7), now),
    counts(since(14), since(7)),
    db.follow.count({ where: { channelId } }),
    db.follow.count({ where: { channelId, createdAt: { lt: since(7) } } }),
    db.deal.findMany({
      where: { channelId, deletedAt: null, status: { in: ["PUBLISHED", "EXPIRED"] } },
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }],
      take: 5,
      select: { id: true, title: true, slug: true, shortId: true, status: true, viewCount: true, clickCount: true, saveCount: true, expiresAt: true },
    }),
    db.follow.findMany({ where: { channelId }, orderBy: { createdAt: "desc" }, take: 5, select: { createdAt: true, user: { select: { name: true, image: true } } } }),
    db.deal.groupBy({ by: ["status"], where: { channelId, deletedAt: null }, _count: { _all: true } }),
  ]);
  return {
    current,
    previous,
    followers: { total: followersNow, new7d: followersNow - followersPrev },
    topDeals,
    recentFollowers,
    dealsByStatus: Object.fromEntries(dealsByStatus.map((r) => [r.status, r._count._all])) as Record<string, number>,
  };
}

export async function followersPage(channelId: string, page = 1, pageSize = 30) {
  const [rows, total] = await Promise.all([
    db.follow.findMany({ where: { channelId }, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { createdAt: true, user: { select: { name: true, image: true } } } }),
    db.follow.count({ where: { channelId } }),
  ]);
  // Privacy: owners see a display name and when they followed. Never emails, ids or locations.
  return {
    items: rows.map((r) => ({ name: r.user.name, image: r.user.image, followedAt: r.createdAt.toISOString() })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}
