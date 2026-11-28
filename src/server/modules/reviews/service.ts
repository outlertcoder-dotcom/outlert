import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { averageRating } from "@/lib/reviews";
import { dealPathSegment } from "@/lib/slug";
import { writeAudit } from "@/server/audit";
import type { Actor } from "@/server/auth/permissions";
import { hasPermission } from "@/server/auth/permissions";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";

type Tx = Prisma.TransactionClient;

/**
 * Deal reviews: one 1–5 star rating (+ optional text) per member per deal.
 * Rules: reviews show immediately; members can flag them; moderators (DEALS_MODERATE)
 * remove or clear flags from /admin/reviews; the channel owner can reply once (editable).
 * Deal.reviewCount / ratingSum always reflect visible reviews (recomputed in the same tx).
 */

/** Deals that can be reviewed: published or expired, not deleted, channel active. */
const reviewableDealWhere = {
  deletedAt: null,
  isHiddenPendingReview: false,
  status: { in: ["PUBLISHED" as const, "EXPIRED" as const] },
  channel: { status: "ACTIVE" as const, deletedAt: null },
};

async function syncTotals(tx: Tx, dealId: string) {
  await tx.$executeRaw`
    UPDATE "Deal" SET
      "reviewCount" = (SELECT count(*) FROM "DealReview" WHERE "dealId" = ${dealId} AND "hiddenAt" IS NULL),
      "ratingSum"   = (SELECT coalesce(sum("rating"), 0) FROM "DealReview" WHERE "dealId" = ${dealId} AND "hiddenAt" IS NULL)
    WHERE "id" = ${dealId}`;
}

export type ReviewItem = {
  id: string;
  rating: number;
  body: string | null;
  authorName: string;
  createdAt: string;
  edited: boolean;
  reply: string | null;
  repliedAt: string | null;
  mine: boolean;
  flaggedByMe: boolean;
};

export type DealReviews = {
  count: number;
  average: number | null;
  /** Ratings 5 → 1 with counts, for the summary bars. */
  distribution: { stars: number; count: number }[];
  items: ReviewItem[];
  mine: { rating: number; body: string | null } | null;
  /** Viewer owns the deal's channel (can reply, can't review). */
  isOwner: boolean;
};

const firstNameAndInitial = (name: string | null) => {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Outlert member";
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)![0]!.toUpperCase()}.` : parts[0]!;
};

/** Count + average for the rating line under a deal title. */
export async function getReviewSummary(dealId: string) {
  const d = await db.deal.findUnique({ where: { id: dealId }, select: { reviewCount: true, ratingSum: true } });
  return { count: d?.reviewCount ?? 0, average: d ? averageRating(d.ratingSum, d.reviewCount) : null };
}

/** Visible reviews for a deal, newest first, plus the viewer's own review. Not cached: per viewer. */
export async function getDealReviews(dealId: string, viewerId: string | null, limit = 50): Promise<DealReviews> {
  const deal = await db.deal.findFirst({
    where: { id: dealId, ...reviewableDealWhere },
    select: { reviewCount: true, ratingSum: true, channel: { select: { ownerId: true } } },
  });
  if (!deal) return { count: 0, average: null, distribution: [], items: [], mine: null, isOwner: false };
  const [rows, groups, mine] = await Promise.all([
    db.dealReview.findMany({
      where: { dealId, hiddenAt: null },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        rating: true,
        body: true,
        createdAt: true,
        updatedAt: true,
        reply: true,
        repliedAt: true,
        authorId: true,
        author: { select: { name: true } },
        flags: viewerId ? { where: { userId: viewerId }, select: { userId: true } } : false,
      },
    }),
    db.dealReview.groupBy({ by: ["rating"], where: { dealId, hiddenAt: null }, _count: { _all: true } }),
    viewerId
      ? db.dealReview.findUnique({
          where: { dealId_authorId: { dealId, authorId: viewerId } },
          select: { rating: true, body: true, hiddenAt: true },
        })
      : null,
  ]);
  const byStars = new Map(groups.map((g) => [g.rating, g._count._all]));
  return {
    count: deal.reviewCount,
    average: averageRating(deal.ratingSum, deal.reviewCount),
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: byStars.get(stars) ?? 0 })),
    items: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      body: r.body,
      authorName: firstNameAndInitial(r.author.name),
      createdAt: r.createdAt.toISOString(),
      edited: r.updatedAt.getTime() - r.createdAt.getTime() > 60_000 && !r.repliedAt,
      reply: r.reply,
      repliedAt: r.repliedAt?.toISOString() ?? null,
      mine: r.authorId === viewerId,
      flaggedByMe: Array.isArray(r.flags) && r.flags.length > 0,
    })),
    mine: mine && !mine.hiddenAt ? { rating: mine.rating, body: mine.body } : null,
    isOwner: viewerId === deal.channel.ownerId,
  };
}

/** Create or update the viewer's review. The channel owner can't review their own deal. */
export async function saveReview(actor: Actor, input: { dealId: string; rating: number; body?: string }) {
  const deal = await db.deal.findFirst({
    where: { id: input.dealId, ...reviewableDealWhere },
    select: { id: true, title: true, shortId: true, slug: true, channel: { select: { ownerId: true } } },
  });
  if (!deal) throw new AppError("NOT_FOUND", "This deal isn't available.");
  if (deal.channel.ownerId === actor.id) throw new AppError("VALIDATION", "You can't review your own deal.");

  const existing = await db.dealReview.findUnique({
    where: { dealId_authorId: { dealId: deal.id, authorId: actor.id } },
    select: { id: true, hiddenAt: true },
  });
  if (existing?.hiddenAt) throw new AppError("FORBIDDEN", "Your review of this deal was removed by our moderators.");

  const review = await db.$transaction(async (tx) => {
    const r = await tx.dealReview.upsert({
      where: { dealId_authorId: { dealId: deal.id, authorId: actor.id } },
      create: { dealId: deal.id, authorId: actor.id, rating: input.rating, body: input.body ?? null },
      update: { rating: input.rating, body: input.body ?? null },
      select: { id: true },
    });
    await syncTotals(tx, deal.id);
    return r;
  });

  if (!existing) {
    await notify({
      userId: deal.channel.ownerId,
      type: "NEW_REVIEW",
      title: `New ${input.rating}-star review on “${deal.title.slice(0, 60)}”`,
      body: input.body ? input.body.slice(0, 140) : "Someone rated your deal.",
      href: `/deals/${dealPathSegment(deal.slug, deal.shortId)}#reviews`,
      dedupeKey: `review:${review.id}`,
    }).catch((e) => console.error("[reviews] notify", e));
  }
  return { id: review.id, created: !existing };
}

export async function deleteOwnReview(actor: Actor, dealId: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.dealReview.deleteMany({ where: { dealId, authorId: actor.id, hiddenAt: null } });
    if (count === 0) throw new AppError("NOT_FOUND", "You haven't reviewed this deal.");
    await syncTotals(tx, dealId);
  });
  return { deleted: true };
}

/** The channel owner's public reply (one per review; saving again replaces it). */
export async function replyToReview(actor: Actor, reviewId: string, reply: string) {
  const { count } = await db.dealReview.updateMany({
    where: { id: reviewId, hiddenAt: null, deal: { channel: { ownerId: actor.id } } },
    data: { reply, repliedAt: new Date() },
  });
  if (count === 0) throw new AppError("NOT_FOUND", "This review isn't available.");
  return { replied: true };
}

/** A member flags a review for moderators (once each; not their own review). */
export async function flagReview(actor: Actor, reviewId: string) {
  const review = await db.dealReview.findFirst({ where: { id: reviewId, hiddenAt: null }, select: { authorId: true } });
  if (!review) throw new AppError("NOT_FOUND", "This review isn't available.");
  if (review.authorId === actor.id) throw new AppError("VALIDATION", "You can't flag your own review.");
  const duplicate = await db.$transaction(async (tx) => {
    const added =
      (await tx.reviewFlag.createMany({ data: [{ reviewId, userId: actor.id }], skipDuplicates: true })).count > 0;
    if (added) await tx.dealReview.update({ where: { id: reviewId }, data: { flagCount: { increment: 1 } } });
    return !added;
  });
  return { flagged: true, duplicate };
}

/* ---------------- Moderation (/admin/reviews) ---------------- */

function assertModerator(actor: Actor) {
  if (!hasPermission(actor, "DEALS_MODERATE")) throw new AppError("FORBIDDEN");
}

export async function listFlaggedReviews(actor: Actor, limit = 100) {
  assertModerator(actor);
  const rows = await db.dealReview.findMany({
    where: { flagCount: { gt: 0 }, hiddenAt: null },
    orderBy: [{ flagCount: "desc" }, { createdAt: "asc" }],
    take: limit,
    select: {
      id: true,
      rating: true,
      body: true,
      flagCount: true,
      createdAt: true,
      author: { select: { id: true, name: true, email: true } },
      deal: { select: { title: true, slug: true, shortId: true } },
    },
  });
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    dealHref: `/deals/${dealPathSegment(r.deal.slug, r.deal.shortId)}`,
  }));
}

export async function countFlaggedReviews() {
  return db.dealReview.count({ where: { flagCount: { gt: 0 }, hiddenAt: null } });
}

/** Remove (hide) a review. Audited in the same transaction; deal totals recomputed. */
export async function hideReview(actor: Actor, reviewId: string) {
  assertModerator(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.dealReview.findFirst({
      where: { id: reviewId, hiddenAt: null },
      select: { id: true, dealId: true, rating: true, body: true, authorId: true, flagCount: true },
    });
    if (!r) throw new AppError("NOT_FOUND", "This review isn't available.");
    await tx.dealReview.update({ where: { id: r.id }, data: { hiddenAt: new Date() } });
    await syncTotals(tx, r.dealId);
    await writeAudit(
      {
        actorId: actor.id,
        actorRole: actor.platformRole,
        action: "review.remove",
        entityType: "DealReview",
        entityId: r.id,
        before: r,
        after: { hidden: true },
      },
      tx,
    );
  });
  return { removed: true };
}

/** Keep a review: clear its flags (members can flag it again later). Audited. */
export async function dismissReviewFlags(actor: Actor, reviewId: string) {
  assertModerator(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.dealReview.findFirst({
      where: { id: reviewId, hiddenAt: null },
      select: { id: true, flagCount: true },
    });
    if (!r) throw new AppError("NOT_FOUND", "This review isn't available.");
    await tx.reviewFlag.deleteMany({ where: { reviewId: r.id } });
    await tx.dealReview.update({ where: { id: r.id }, data: { flagCount: 0 } });
    await writeAudit(
      {
        actorId: actor.id,
        actorRole: actor.platformRole,
        action: "review.keep",
        entityType: "DealReview",
        entityId: r.id,
        before: { flagCount: r.flagCount },
        after: { flagCount: 0 },
      },
      tx,
    );
  });
  return { kept: true };
}
