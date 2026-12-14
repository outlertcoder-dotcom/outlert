import { dealEndOn } from "@/lib/deals/expiry";
import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { after } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type { DealStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { canSeller, MATERIAL_FIELDS, type SellerAction } from "@/lib/deals/lifecycle";
import type { ReviewProgress } from "@/lib/deals/review-note";
import { decidePublish, riskScore, type PublishDecision } from "@/lib/deals/risk";
import { createShortId, slugify } from "@/lib/slug";
import {
  dealDiscount,
  draftDealSchema,
  formatDiscount,
  MIN_DISCOUNT_OFFERS,
  publishDealSchemaFor,
  type DealFormInput,
  type DealInput,
} from "@/lib/validation/deal";
import type { Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db, type Tx } from "@/server/db/client";
import { currencyForCountry } from "@/lib/money";
import { addressFromInput } from "@/server/modules/geo/address";
import { toCityOption } from "@/server/modules/geo/cities";
import { releaseAsset } from "@/server/modules/media/service";
import { alertDealSubmitted } from "@/server/modules/moderation/alerts";
import { collectSignals, storeSignals } from "@/server/modules/moderation/risk";
import { getSetting } from "@/server/modules/settings/service";
import { publicUrl } from "@/server/storage/r2";
import { fanOutNewDeal } from "./fanout";
import { formatPlace } from "@/lib/geo";

/*
 * Seller-side deal management. Every function:
 *  - scopes by the actor's own channel (foreign ids → NOT_FOUND),
 *  - checks the lifecycle (src/lib/deals/lifecycle.ts),
 *  - writes an AuditLog row in the same transaction,
 *  - keeps Channel.activeDealCount in sync and expires cached pages.
 */

type OwnChannel = {
  id: string;
  handle: string;
  status: string;
  trustLevel: "NEW" | "STANDARD" | "TRUSTED" | "RESTRICTED";
  phoneE164: string | null;
  whatsappE164: string | null;
  publicEmail: string | null;
  addressId: string | null;
  address: { countryCode: string } | null;
};

async function ownChannel(actor: Actor): Promise<OwnChannel> {
  const c = await db.channel.findFirst({
    where: { ownerId: actor.id, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      handle: true,
      status: true,
      trustLevel: true,
      phoneE164: true,
      whatsappE164: true,
      publicEmail: true,
      addressId: true,
      address: { select: { countryCode: true } },
    },
  });
  if (!c) throw new AppError("FORBIDDEN", "Create a channel first.");
  if (c.status !== "ACTIVE")
    throw new AppError("ACCOUNT_SUSPENDED", "Your channel is suspended, so deals can't be changed.");
  return c;
}

async function ownDeal(channelId: string, dealId: string, client: typeof db | Tx = db) {
  const d = await client.deal.findFirst({
    where: { id: dealId, channelId, deletedAt: null },
    select: {
      id: true,
      shortId: true,
      slug: true,
      status: true,
      title: true,
      expiresAt: true,
      firstPublishedAt: true,
      addressId: true,
      channelId: true,
    },
  });
  if (!d) throw new AppError("NOT_FOUND", "Deal not found.");
  return d;
}

/** Expire cached public pages. updateTag (immediate) inside Server Actions; SWR elsewhere. */
export function invalidateDeal(shortId: string | null, handle: string | null) {
  const tags = ["deals", "channels", ...(shortId ? [`deal:${shortId}`] : []), ...(handle ? [`channel:${handle}`] : [])];
  for (const tag of tags) {
    try {
      updateTag(tag);
    } catch {
      try {
        revalidateTag(tag, "max");
      } catch {
        // scripts/tests: no cache scope
      }
    }
  }
}

export async function syncActiveDealCount(channelId: string, client: typeof db | Tx = db) {
  const now = new Date();
  const n = await client.deal.count({
    where: { channelId, deletedAt: null, status: "PUBLISHED", isHiddenPendingReview: false, expiresAt: { gt: now } },
  });
  await client.channel.update({ where: { id: channelId }, data: { activeDealCount: n } });
}

/* ---------------- Reading for the editor ---------------- */

const editorSelect = {
  id: true,
  shortId: true,
  slug: true,
  status: true,
  title: true,
  itemName: true,
  description: true,
  dealType: true,
  categoryId: true,
  offerKind: true,
  currency: true,
  originalPrice: true,
  dealPrice: true,
  discountPercent: true,
  offerSummary: true,
  couponCode: true,
  redemptionMethod: true,
  externalUrl: true,
  affiliateUrl: true,
  contactPhoneE164: true,
  addressId: true,
  availability: true,
  startsAt: true,
  expiresAt: true,
  terms: true,
  rejectionReason: true,
  statusChangedAt: true,
  publishedAt: true,
  firstPublishedAt: true,
  viewCount: true,
  clickCount: true,
  saveCount: true,
  createdAt: true,
  updatedAt: true,
  address: {
    select: {
      line1: true,
      city: true,
      region: true,
      postalCode: true,
      countryCode: true,
      cityId: true,
      cityRef: {
        select: {
          id: true,
          name: true,
          countryCode: true,
          admin1Code: true,
          admin1Name: true,
          latitude: true,
          longitude: true,
          timezone: true,
        },
      },
    },
  },
  images: {
    orderBy: { sortOrder: "asc" },
    select: { assetId: true, altText: true, asset: { select: { variants: true } } },
  },
} satisfies Prisma.DealSelect;

export async function getEditableDeal(ownerId: string, dealId: string) {
  const d = await db.deal.findFirst({
    where: { id: dealId, deletedAt: null, channel: { ownerId } },
    select: editorSelect,
  });
  if (!d) return null;
  const toStr = (v: Prisma.Decimal | null) => (v === null ? "" : Number(v).toString());
  const form: DealFormInput = {
    title: d.title,
    itemName: d.itemName ?? "",
    description: d.description,
    dealType: d.dealType,
    categoryId: d.categoryId,
    offerKind: d.offerKind,
    currency: d.currency as DealFormInput["currency"],
    originalPrice: toStr(d.originalPrice),
    dealPrice: toStr(d.dealPrice),
    percentOff:
      d.offerKind === "PERCENT_OFF" && d.discountPercent !== null ? String(Math.round(Number(d.discountPercent))) : "",
    offerSummary: d.offerSummary ?? "",
    couponCode: d.couponCode ?? "",
    redemptionMethod: d.redemptionMethod,
    externalUrl: d.externalUrl ?? "",
    affiliateUrl: d.affiliateUrl ?? "",
    contactPhone: d.contactPhoneE164 ?? "",
    location: d.addressId
      ? "custom"
      : d.redemptionMethod === "IN_STORE" || d.redemptionMethod === "CONTACT_SELLER"
        ? "channel"
        : "none",
    address: {
      line1: d.address?.line1 ?? "",
      cityId: d.address?.cityId ?? null,
      city: d.address?.city ?? "",
      region: d.address?.region ?? "",
      postalCode: d.address?.postalCode ?? "",
      countryCode: d.address?.countryCode ?? "US",
    },
    availability: d.availability,
    startsAt: d.startsAt?.toISOString() ?? "",
    expiresAt: d.expiresAt?.toISOString() ?? "",
    terms: d.terms ?? "",
    images: d.images.map((i) => ({ assetId: i.assetId, alt: i.altText ?? "" })),
  };
  const previews = Object.fromEntries(
    d.images.map((i) => {
      const v = (i.asset.variants ?? {}) as Record<string, string>;
      return [i.assetId, v.card ? publicUrl(v.card) : null];
    }),
  ) as Record<string, string | null>;
  return {
    id: d.id,
    shortId: d.shortId,
    slug: d.slug,
    status: d.status,
    rejectionReason: d.rejectionReason,
    statusChangedAt: d.statusChangedAt.toISOString(),
    publishedAt: d.publishedAt?.toISOString() ?? null,
    expiresAt: d.expiresAt?.toISOString() ?? null,
    stats: { views: d.viewCount, clicks: d.clickCount, saves: d.saveCount },
    form,
    previews,
    city: d.address?.cityRef ? toCityOption(d.address.cityRef) : null,
  };
}
export type EditableDeal = NonNullable<Awaited<ReturnType<typeof getEditableDeal>>>;

/* ---------------- Listing for the seller ---------------- */

export const SELLER_TABS = {
  all: null,
  live: ["PUBLISHED"],
  review: ["PENDING_REVIEW"],
  drafts: ["DRAFT"],
  paused: ["PAUSED"],
  expired: ["EXPIRED"],
  rejected: ["REJECTED", "REMOVED"],
  archived: ["ARCHIVED"],
} as const satisfies Record<string, readonly DealStatus[] | null>;
export type SellerTab = keyof typeof SELLER_TABS;

/** How far the owner's channel is through the "first N deals are reviewed" rule (see decidePublish). */
export async function reviewProgress(ownerId: string): Promise<ReviewProgress | null> {
  const c = await db.channel.findFirst({
    where: { ownerId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, trustLevel: true },
  });
  if (!c) return null;
  const [approvals, required] = await Promise.all([
    db.moderationAction.count({ where: { type: "APPROVE_DEAL", deal: { channelId: c.id } } }),
    getSetting<number>("moderation.newChannelApprovalsRequired"),
  ]);
  return { trustLevel: c.trustLevel, approvals, required };
}

export async function listOwnDeals(
  ownerId: string,
  opts: { tab: SellerTab; q?: string; page?: number; pageSize?: number },
) {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  const statuses = SELLER_TABS[opts.tab];
  const base: Prisma.DealWhereInput = { deletedAt: null, channel: { ownerId, deletedAt: null } };
  const where: Prisma.DealWhereInput = {
    ...base,
    ...(statuses ? { status: { in: [...statuses] } } : { status: { not: "ARCHIVED" } }),
    ...(opts.q ? { title: { contains: opts.q.slice(0, 80), mode: "insensitive" } } : {}),
  };
  const [rows, total, grouped] = await Promise.all([
    db.deal.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        shortId: true,
        slug: true,
        title: true,
        status: true,
        offerKind: true,
        offerSummary: true,
        currency: true,
        originalPrice: true,
        dealPrice: true,
        discountPercent: true,
        expiresAt: true,
        startsAt: true,
        publishedAt: true,
        updatedAt: true,
        viewCount: true,
        clickCount: true,
        saveCount: true,
        rejectionReason: true,
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { asset: { select: { variants: true } } } },
        category: { select: { name: true, icon: true, parent: { select: { icon: true } } } },
      },
    }),
    db.deal.count({ where }),
    db.deal.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
  ]);
  const byStatus = Object.fromEntries(grouped.map((g) => [g.status, g._count._all])) as Partial<
    Record<DealStatus, number>
  >;
  const counts = Object.fromEntries(
    (Object.keys(SELLER_TABS) as SellerTab[]).map((t) => {
      const s = SELLER_TABS[t];
      const n = s
        ? s.reduce((a, st) => a + (byStatus[st] ?? 0), 0)
        : Object.entries(byStatus).reduce((a, [st, c]) => a + (st === "ARCHIVED" ? 0 : (c ?? 0)), 0);
      return [t, n];
    }),
  ) as Record<SellerTab, number>;
  return {
    items: rows.map((r) => {
      const v = (r.images[0]?.asset.variants ?? {}) as Record<string, string>;
      return {
        ...r,
        originalPrice: r.originalPrice?.toString() ?? null,
        dealPrice: r.dealPrice?.toString() ?? null,
        discountPercent: r.discountPercent ? Number(r.discountPercent) : null,
        expiresAt: r.expiresAt?.toISOString() ?? null,
        startsAt: r.startsAt?.toISOString() ?? null,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        updatedAt: r.updatedAt.toISOString(),
        thumb: v.thumb ? publicUrl(v.thumb) : null,
        category: { name: r.category.name, icon: r.category.icon ?? r.category.parent?.icon ?? null },
        images: undefined,
      };
    }),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    counts,
    now: Date.now(),
  };
}
export type OwnDealRow = Awaited<ReturnType<typeof listOwnDeals>>["items"][number];

/* ---------------- Create / update ---------------- */

export type SaveIntent = "draft" | "publish";
export type SaveResult = {
  dealId: string;
  shortId: string;
  slug: string;
  status: DealStatus;
  decision: PublishDecision | null;
};

function fieldError(field: string, message: string): never {
  throw new AppError("VALIDATION", message, { fieldErrors: { [field]: [message] } });
}

function zodToAppError(e: unknown): never {
  if (e && typeof e === "object" && "issues" in e) {
    const fieldErrors: Record<string, string[]> = {};
    for (const i of (e as { issues: { path: (string | number)[]; message: string }[] }).issues) {
      const k = i.path.join(".") || "_";
      (fieldErrors[k] ??= []).push(i.message);
    }
    throw new AppError("VALIDATION", "Check the highlighted fields.", { fieldErrors });
  }
  throw e;
}

export async function saveDeal(
  actor: Actor,
  input: { dealId?: string; data: unknown; intent: SaveIntent },
  now = new Date(),
): Promise<SaveResult> {
  const channel = await ownChannel(actor);
  const existing = input.dealId ? await ownDeal(channel.id, input.dealId) : null;
  const status: DealStatus = existing?.status ?? "DRAFT";

  if (existing && !canSeller("edit", status))
    throw new AppError(
      "CONFLICT",
      status === "REMOVED" ? "Removed deals can't be edited." : "Restore this deal to drafts before editing it.",
    );
  const isDraftLike = status === "DRAFT" || status === "REJECTED";
  // Live deals only save with full validation; "draft" makes sense only before publishing.
  const intent: SaveIntent = isDraftLike ? input.intent : "publish";
  let data: DealInput;
  try {
    data = (
      intent === "publish"
        ? publishDealSchemaFor(await getSetting<number>("deals.minDiscountPercent"))
        : draftDealSchema
    ).parse(input.data);
  } catch (e) {
    zodToAppError(e);
  }
  // A deal-specific address must be in the channel's country (the editor shows it read-only).
  const channelCountry = channel.address?.countryCode ?? null;
  if (data.location === "custom" && channelCountry && data.address.countryCode !== channelCountry)
    fieldError("address.countryCode", "Deal addresses must be in your channel's country");

  const category = data.categoryId
    ? await db.category.findFirst({ where: { id: data.categoryId, isActive: true }, select: { id: true } })
    : null;
  if (!category) fieldError("categoryId", "Choose a category");

  if (intent === "publish") {
    if (
      data.redemptionMethod === "CONTACT_SELLER" &&
      !data.contactPhone &&
      !channel.phoneE164 &&
      !channel.whatsappE164 &&
      !channel.publicEmail
    ) {
      fieldError("contactPhone", "Add a phone number here or in Channel settings so buyers can reach you");
    }
    if (data.location === "channel" && !channel.addressId)
      fieldError("location", "Your channel has no address yet. Add one in Channel settings or enter one here");
  }

  // Images: must be this user's DEAL_IMAGE uploads, processed, and either free or already on this deal.
  const assetIds = data.images.map((i) => i.assetId);
  if (new Set(assetIds).size !== assetIds.length) fieldError("images", "Each photo can be added once");
  if (assetIds.length) {
    const assets = await db.mediaAsset.findMany({
      where: { id: { in: assetIds }, ownerId: actor.id, purpose: "DEAL_IMAGE" },
      select: { id: true, status: true, dealImages: { select: { dealId: true } } },
    });
    const ok = new Set(
      assets
        .filter(
          (a) =>
            a.status === "READY" ||
            (a.status === "ATTACHED" && existing && a.dealImages.every((di) => di.dealId === existing.id)),
        )
        .map((a) => a.id),
    );
    if (assetIds.some((id) => !ok.has(id)))
      fieldError("images", "A photo couldn't be used. Remove it and upload it again");
  }

  // "Percent off" offers advertise a percentage, not prices.
  const percentOffer = data.offerKind === "PERCENT_OFF";
  const discount = dealDiscount(data);
  const outboundUrl =
    data.redemptionMethod === "AFFILIATE_LINK"
      ? data.affiliateUrl
      : data.redemptionMethod === "EXTERNAL_LINK"
        ? data.externalUrl
        : null;
  const outboundHost = outboundUrl ? new URL(outboundUrl).hostname.replace(/^www\./, "") : null;
  // Deal address: chosen city (centre) or postal code. Drafts may leave the city empty.
  const customAddress =
    data.location === "custom" && (data.address.cityId !== null || data.address.city)
      ? (
          await addressFromInput(
            {
              countryCode: data.address.countryCode,
              cityId: data.address.cityId,
              city: data.address.city,
              region: data.address.region,
              postalCode: data.address.postalCode,
            },
            { city: "address.cityId" },
          )
        ).data
      : null;

  const fields = {
    title: data.title,
    slug: slugify(data.title) || "deal",
    itemName: data.itemName || null,
    description: data.description,
    dealType: data.dealType,
    categoryId: category.id,
    offerKind: data.offerKind,
    currency: data.currency,
    originalPrice: percentOffer ? null : data.originalPrice,
    dealPrice: percentOffer ? null : data.dealPrice,
    discountPercent: discount,
    offerSummary: data.offerSummary || null,
    couponCode: data.couponCode,
    redemptionMethod: data.redemptionMethod,
    // Keep only the link the chosen method uses, so a stale URL can't linger.
    externalUrl: data.redemptionMethod === "EXTERNAL_LINK" ? data.externalUrl : null,
    affiliateUrl: data.redemptionMethod === "AFFILIATE_LINK" ? data.affiliateUrl : null,
    outboundHost,
    contactPhoneE164: data.contactPhone,
    availability: data.availability,
    startsAt: data.startsAt,
    expiresAt: data.expiresAt,
    terms: data.terms || null,
  };

  // Moderation decision (publish intent only).
  let decision: PublishDecision | null = null;
  let nextStatus: DealStatus = status;
  let signals: Awaited<ReturnType<typeof collectSignals>> = [];
  const materialChange = existing ? await isMaterialChange(existing.id, fields, assetIds) : true;
  if (
    intent === "publish" &&
    (isDraftLike || (status === "PUBLISHED" && materialChange) || status === "PENDING_REVIEW")
  ) {
    signals = await collectSignals(
      {
        ...fields,
        id: existing?.id,
        channelId: channel.id,
        discountPercent: discount,
        offerSummary: fields.offerSummary,
        terms: fields.terms,
        expiresAt: data.expiresAt,
      },
      db,
      now,
    );
    const [approvedDeals, approvalsRequired] = await Promise.all([
      db.moderationAction.count({ where: { type: "APPROVE_DEAL", deal: { channelId: channel.id } } }),
      getSetting<number>("moderation.newChannelApprovalsRequired"),
    ]);
    decision = decidePublish({ trustLevel: channel.trustLevel, approvedDeals, approvalsRequired, signals });
    if (status === "PENDING_REVIEW") nextStatus = "PENDING_REVIEW";
    else nextStatus = decision.outcome === "PUBLISH" ? "PUBLISHED" : "PENDING_REVIEW";
  }

  const goesLive = nextStatus === "PUBLISHED" && status !== "PUBLISHED";
  const result = await db.$transaction(async (tx) => {
    // Custom address (deal-specific). "channel"/"none" → no own address.
    let addressId = existing?.addressId ?? null;
    if (data.location === "custom" && customAddress) {
      const addr = { line1: data.address.line1 || null, ...customAddress };
      if (addressId) await tx.address.update({ where: { id: addressId }, data: addr });
      else addressId = (await tx.address.create({ data: addr })).id;
    } else if (addressId) {
      await tx.address.delete({ where: { id: addressId } }).catch(() => undefined);
      addressId = null;
    }

    const statusFields =
      nextStatus !== status || !existing
        ? {
            status: nextStatus,
            statusChangedAt: now,
            ...(goesLive
              ? { publishedAt: now, firstPublishedAt: existing?.firstPublishedAt ?? now, rejectionReason: null }
              : {}),
            ...(nextStatus === "PENDING_REVIEW" ? { rejectionReason: null } : {}),
          }
        : {};

    const deal = existing
      ? await tx.deal.update({
          where: { id: existing.id },
          data: {
            ...fields,
            addressId,
            ...statusFields,
            ...(signals.length || decision ? { riskScore: riskScore(signals) } : {}),
          },
          select: { id: true, shortId: true, slug: true, status: true },
        })
      : await tx.deal.create({
          data: {
            ...fields,
            addressId,
            shortId: createShortId(),
            channelId: channel.id,
            authorId: actor.id,
            ...statusFields,
            status: nextStatus,
            riskScore: riskScore(signals),
          },
          select: { id: true, shortId: true, slug: true, status: true },
        });

    // Images: replace ordering; claim new assets.
    const before = existing
      ? await tx.dealImage.findMany({ where: { dealId: deal.id }, select: { assetId: true } })
      : [];
    await tx.dealImage.deleteMany({ where: { dealId: deal.id } });
    if (data.images.length) {
      await tx.dealImage.createMany({
        data: data.images.map((img, i) => ({
          dealId: deal.id,
          assetId: img.assetId,
          sortOrder: i,
          altText: img.alt || null,
        })),
      });
      await tx.mediaAsset.updateMany({
        where: { id: { in: assetIds }, status: "READY" },
        data: { status: "ATTACHED", attachedAt: now },
      });
    }
    const removed = before.map((b) => b.assetId).filter((id) => !assetIds.includes(id));

    if (decision) await storeSignals(deal.id, signals, tx);
    await writeAudit(
      {
        actorId: actor.id,
        actorRole: actor.platformRole,
        action: existing
          ? nextStatus !== status
            ? `deal.${nextStatus === "PUBLISHED" ? "publish" : nextStatus === "PENDING_REVIEW" ? "submit" : "update"}`
            : "deal.update"
          : intent === "publish"
            ? `deal.create_${nextStatus === "PUBLISHED" ? "publish" : "submit"}`
            : "deal.create_draft",
        entityType: "Deal",
        entityId: deal.id,
        before: existing ? { status } : undefined,
        after: {
          status: nextStatus,
          title: fields.title,
          dealPrice: fields.dealPrice,
          originalPrice: fields.originalPrice,
          decision: decision?.reason,
          signals: signals.map((s) => s.code),
        },
      },
      tx,
    );
    await syncActiveDealCount(channel.id, tx);
    return { deal, removed };
  });

  for (const id of result.removed) await releaseAsset(id).catch(() => undefined);
  invalidateDeal(result.deal.shortId, channel.handle);
  if (goesLive && !existing?.firstPublishedAt) scheduleFanOut(result.deal.id);
  if (nextStatus === "PENDING_REVIEW" && status !== "PENDING_REVIEW") scheduleReviewAlert(result.deal.id);
  return {
    dealId: result.deal.id,
    shortId: result.deal.shortId,
    slug: result.deal.slug,
    status: result.deal.status,
    decision,
  };
}

function scheduleFanOut(dealId: string) {
  try {
    after(() => fanOutNewDeal(dealId).catch((e) => console.error("[deals] fan-out", e)));
  } catch {
    // Outside a request (tests/scripts): run inline.
    void fanOutNewDeal(dealId).catch((e) => console.error("[deals] fan-out", e));
  }
}

/** Tell moderators a deal entered the queue, after the response is sent. */
function scheduleReviewAlert(dealId: string) {
  try {
    after(() => alertDealSubmitted(dealId));
  } catch {
    // Outside a request (tests/scripts): skip — the daily reminder still covers the queue.
  }
}

async function isMaterialChange(dealId: string, next: Record<string, unknown>, assetIds: string[]) {
  const cur = await db.deal.findUniqueOrThrow({
    where: { id: dealId },
    select: {
      title: true,
      description: true,
      itemName: true,
      originalPrice: true,
      dealPrice: true,
      offerKind: true,
      offerSummary: true,
      couponCode: true,
      externalUrl: true,
      affiliateUrl: true,
      redemptionMethod: true,
      images: { orderBy: { sortOrder: "asc" }, select: { assetId: true } },
    },
  });
  const norm = (v: unknown) => (v instanceof Prisma.Decimal ? Number(v) : v === undefined ? null : v);
  for (const f of MATERIAL_FIELDS) {
    if (f === "images") {
      if (JSON.stringify(cur.images.map((i) => i.assetId)) !== JSON.stringify(assetIds)) return true;
      continue;
    }
    if (norm((cur as Record<string, unknown>)[f]) !== norm(next[f])) return true;
  }
  return false;
}

/* ---------------- Status changes ---------------- */

async function assertMinDiscount(dealId: string) {
  const [d, min] = await Promise.all([
    db.deal.findUniqueOrThrow({ where: { id: dealId }, select: { offerKind: true, discountPercent: true } }),
    getSetting<number>("deals.minDiscountPercent"),
  ]);
  const pct = d.discountPercent === null ? null : Number(d.discountPercent);
  if (min > 0 && MIN_DISCOUNT_OFFERS.includes(d.offerKind) && pct !== null && pct < min) {
    throw new AppError(
      "VALIDATION",
      `This deal is ${formatDiscount(pct)} off. Deals need at least ${min}% off to go live: edit the price first.`,
    );
  }
}

export async function changeDealStatus(
  actor: Actor,
  dealId: string,
  action: Exclude<SellerAction, "edit" | "submit">,
  opts: { expiresAt?: Date | null } = {},
  now = new Date(),
) {
  const channel = await ownChannel(actor);
  const deal = await ownDeal(channel.id, dealId);
  if (!canSeller(action, deal.status))
    throw new AppError(
      "CONFLICT",
      `You can't ${action} a deal that is ${deal.status.toLowerCase().replace("_", " ")}.`,
    );

  let next: DealStatus = deal.status;
  const data: Prisma.DealUpdateInput = {};
  let decision: PublishDecision | null = null;

  // Going live again (resume, renew) must meet today's minimum discount, like publishing does: the deal may predate
  // the rule or the setting may have been raised since.
  if (action === "resume" || action === "renew") await assertMinDiscount(deal.id);

  switch (action) {
    case "pause":
      next = "PAUSED";
      break;
    case "resume":
      if (!deal.expiresAt)
        throw new AppError(
          "VALIDATION",
          "This deal has no end date. Edit it and choose when it ends, then publish again.",
        );
      next = deal.expiresAt <= now ? "EXPIRED" : "PUBLISHED";
      break;
    case "withdraw":
      next = "DRAFT";
      break;
    case "archive":
      next = "ARCHIVED";
      break;
    case "restore":
      next = "DRAFT";
      break;
    case "delete":
      data.deletedAt = now;
      break;
    case "renew": {
      // Every live deal has an end date: 11:59 PM Eastern on the chosen day.
      const exp = opts.expiresAt ? dealEndOn(opts.expiresAt) : null;
      if (!exp || exp.getTime() <= now.getTime() + 15 * 60_000 || exp.getTime() > now.getTime() + 366 * 86_400_000) {
        throw new AppError("VALIDATION", "Pick a new end date within the next year.", {
          fieldErrors: { expiresAt: ["Pick a new end date within the next year"] },
        });
      }
      const full = await db.deal.findUniqueOrThrow({
        where: { id: deal.id },
        select: {
          title: true,
          description: true,
          offerSummary: true,
          terms: true,
          discountPercent: true,
          originalPrice: true,
          dealPrice: true,
          outboundHost: true,
        },
      });
      const signals = await collectSignals(
        {
          ...full,
          id: deal.id,
          channelId: channel.id,
          discountPercent: full.discountPercent ? Number(full.discountPercent) : null,
          originalPrice: full.originalPrice ? Number(full.originalPrice) : null,
          dealPrice: full.dealPrice ? Number(full.dealPrice) : null,
          expiresAt: exp,
        },
        db,
        now,
      );
      const [approvedDeals, approvalsRequired] = await Promise.all([
        db.moderationAction.count({ where: { type: "APPROVE_DEAL", deal: { channelId: channel.id } } }),
        getSetting<number>("moderation.newChannelApprovalsRequired"),
      ]);
      decision = decidePublish({ trustLevel: channel.trustLevel, approvedDeals, approvalsRequired, signals });
      next = decision.outcome === "PUBLISH" ? "PUBLISHED" : "PENDING_REVIEW";
      data.expiresAt = exp;
      data.riskScore = riskScore(signals);
      if (next === "PUBLISHED") data.publishedAt = now; // renewed deals count as fresh
      await storeSignals(deal.id, signals);
      break;
    }
  }

  await db.$transaction(async (tx) => {
    await tx.deal.update({
      where: { id: deal.id },
      data: { ...data, ...(next !== deal.status ? { status: next, statusChangedAt: now } : {}) },
    });
    await writeAudit(
      {
        actorId: actor.id,
        actorRole: actor.platformRole,
        action: `deal.${action}`,
        entityType: "Deal",
        entityId: deal.id,
        before: { status: deal.status },
        after: { status: next, deleted: action === "delete" || undefined, decision: decision?.reason },
      },
      tx,
    );
    await syncActiveDealCount(channel.id, tx);
  });
  invalidateDeal(deal.shortId, channel.handle);
  if (next === "PENDING_REVIEW" && deal.status !== "PENDING_REVIEW") scheduleReviewAlert(deal.id);
  return { status: next, deleted: action === "delete", decision };
}

/* ---------------- Duplicate ---------------- */

/** Copies a deal into a new draft (no images, dates or status). */
export async function duplicateDeal(actor: Actor, dealId: string) {
  const channel = await ownChannel(actor);
  await ownDeal(channel.id, dealId);
  const d = await db.deal.findUniqueOrThrow({ where: { id: dealId } });
  const copy = await db.$transaction(async (tx) => {
    const created = await tx.deal.create({
      data: {
        shortId: createShortId(),
        slug: d.slug,
        channelId: channel.id,
        authorId: actor.id,
        title: `${d.title}`.slice(0, 132) + " (copy)",
        description: d.description,
        itemName: d.itemName,
        dealType: d.dealType,
        redemptionMethod: d.redemptionMethod,
        offerKind: d.offerKind,
        categoryId: d.categoryId,
        currency: d.currency,
        originalPrice: d.originalPrice,
        dealPrice: d.dealPrice,
        discountPercent: d.discountPercent,
        offerSummary: d.offerSummary,
        couponCode: d.couponCode,
        externalUrl: d.externalUrl,
        affiliateUrl: d.affiliateUrl,
        outboundHost: d.outboundHost,
        contactPhoneE164: d.contactPhoneE164,
        terms: d.terms,
        status: "DRAFT",
      },
      select: { id: true },
    });
    await writeAudit(
      {
        actorId: actor.id,
        actorRole: actor.platformRole,
        action: "deal.duplicate",
        entityType: "Deal",
        entityId: created.id,
        after: { from: dealId },
      },
      tx,
    );
    return created;
  });
  return { dealId: copy.id };
}

/** What the editor needs to know about the seller's channel. */
export async function editorContext(ownerId: string) {
  const c = await db.channel.findFirst({
    where: { ownerId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      handle: true,
      verificationStatus: true,
      avatarKey: true,
      trustLevel: true,
      phoneE164: true,
      whatsappE164: true,
      publicEmail: true,
      address: { select: { city: true, region: true, countryCode: true } },
    },
  });
  if (!c) return null;
  const [approvals, required, suspicious, minDiscount, owner] = await Promise.all([
    db.moderationAction.count({ where: { type: "APPROVE_DEAL", channelId: c.id } }),
    getSetting<number>("moderation.newChannelApprovalsRequired"),
    getSetting<number>("risk.suspiciousDiscountPercent"),
    getSetting<number>("deals.minDiscountPercent"),
    db.user.findUnique({ where: { id: ownerId }, select: { timeZone: true } }),
  ]);
  return {
    name: c.name,
    handle: c.handle,
    verified: c.verificationStatus === "VERIFIED",
    avatarUrl: c.avatarKey ? publicUrl(c.avatarKey) : null,
    addressLabel: c.address ? formatPlace(c.address) : null,
    address: c.address ? { city: c.address.city, region: c.address.region, countryCode: c.address.countryCode } : null,
    hasContact: Boolean(c.phoneE164 || c.whatsappE164 || c.publicEmail),
    reviewFirst: c.trustLevel === "RESTRICTED" || (c.trustLevel === "NEW" && approvals < required),
    suspiciousDiscount: suspicious,
    minDiscountPercent: minDiscount,
    countryCode: c.address?.countryCode ?? "US",
    currency: currencyForCountry(c.address?.countryCode),
    /** Deal dates are entered in this zone (the profile setting; the editor falls back to the browser's). */
    timeZone: owner?.timeZone ?? null,
  };
}

export function toEditorCategories(
  tree: { id: string; name: string; icon: string | null; children: { id: string; name: string }[] }[],
) {
  return tree.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    children: c.children.map((ch) => ({ id: ch.id, name: ch.name, icon: c.icon })),
  }));
}
