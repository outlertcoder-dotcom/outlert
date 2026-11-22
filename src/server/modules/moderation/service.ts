import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { canModerator } from "@/lib/deals/lifecycle";
import { REJECTION_REASONS, type RejectionReason } from "@/lib/deals/risk";
import { AppError } from "@/lib/errors";
import { dealPathSegment } from "@/lib/slug";
import type { Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { fanOutNewDeal } from "@/server/modules/deals/fanout";
import { invalidateDeal, syncActiveDealCount } from "@/server/modules/deals/manage";
import { cardSelect, toCard } from "@/server/modules/deals/queries";
import { notify } from "@/server/modules/notifications/service";
import { getSetting } from "@/server/modules/settings/service";

/*
 * Moderation core (Phase 6): the pending-review queue and approve/reject.
 * Reports, removals, appeals and the full admin panel come in Phase 8.
 * Callers must hold DEALS_MODERATE (checked in the actions).
 */

export async function moderationQueue(opts: { page?: number; pageSize?: number } = {}) {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  const where: Prisma.DealWhereInput = { status: "PENDING_REVIEW", deletedAt: null };
  const [rows, total] = await Promise.all([
    db.deal.findMany({
      where,
      orderBy: [{ riskScore: "desc" }, { statusChangedAt: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        ...cardSelect,
        description: true,
        terms: true,
        couponCode: true,
        externalUrl: true,
        affiliateUrl: true,
        riskScore: true,
        statusChangedAt: true,
        firstPublishedAt: true,
        channel: { select: { ...cardSelect.channel.select, id: true, trustLevel: true, createdAt: true, _count: { select: { deals: true } } } },
        riskSignals: { where: { clearedAt: null }, select: { code: true, severity: true, details: true } },
      },
    }),
    db.deal.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      card: toCard(r),
      description: r.description,
      terms: r.terms,
      couponCode: r.couponCode,
      link: r.affiliateUrl ?? r.externalUrl,
      riskScore: r.riskScore,
      submittedAt: r.statusChangedAt.toISOString(),
      isEdit: Boolean(r.firstPublishedAt),
      signals: r.riskSignals,
      channel: { id: r.channel.id, handle: r.channel.handle, name: r.channel.name, trustLevel: r.channel.trustLevel, since: r.channel.createdAt.toISOString(), deals: r.channel._count.deals },
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

async function pendingDeal(dealId: string) {
  const d = await db.deal.findFirst({
    where: { id: dealId, deletedAt: null },
    select: { id: true, status: true, title: true, slug: true, shortId: true, firstPublishedAt: true, channelId: true, authorId: true, channel: { select: { handle: true, ownerId: true, trustLevel: true } } },
  });
  if (!d) throw new AppError("NOT_FOUND");
  return d;
}

export async function approveDeal(actor: Actor, dealId: string, note?: string, now = new Date()) {
  const d = await pendingDeal(dealId);
  if (!canModerator("approve", d.status)) throw new AppError("CONFLICT", "This deal isn't waiting for review any more.");
  if (d.authorId === actor.id || d.channel.ownerId === actor.id) throw new AppError("FORBIDDEN", "You can't review your own deal.");

  const graduated = await db.$transaction(async (tx) => {
    const { count } = await tx.deal.updateMany({ where: { id: d.id, status: "PENDING_REVIEW" }, data: { status: "PUBLISHED", statusChangedAt: now, publishedAt: now, firstPublishedAt: d.firstPublishedAt ?? now, rejectionReason: null, isHiddenPendingReview: false } });
    if (!count) throw new AppError("CONFLICT", "Someone else just reviewed this deal.");
    const action = await tx.moderationAction.create({ data: { actorId: actor.id, type: "APPROVE_DEAL", dealId: d.id, channelId: d.channelId, targetUserId: d.channel.ownerId, reasonCode: "approved", internalNote: note?.slice(0, 2000) } });
    await tx.dealRiskSignal.updateMany({ where: { dealId: d.id, clearedAt: null }, data: { clearedAt: now } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "moderation.approve_deal", entityType: "Deal", entityId: d.id, before: { status: "PENDING_REVIEW" }, after: { status: "PUBLISHED", moderationActionId: action.id } }, tx);

    // New channels graduate to STANDARD after enough approved deals.
    let grad = false;
    if (d.channel.trustLevel === "NEW") {
      const required = await getSetting<number>("moderation.newChannelApprovalsRequired", tx);
      const approvals = await tx.moderationAction.count({ where: { type: "APPROVE_DEAL", channelId: d.channelId } });
      if (approvals >= required) {
        await tx.channel.update({ where: { id: d.channelId }, data: { trustLevel: "STANDARD" } });
        await tx.moderationAction.create({ data: { actorId: actor.id, type: "CHANGE_TRUST_LEVEL", channelId: d.channelId, targetUserId: d.channel.ownerId, reasonCode: "auto_graduation", internalNote: `${approvals} approved deals` } });
        await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.trust_graduate", entityType: "Channel", entityId: d.channelId, before: { trustLevel: "NEW" }, after: { trustLevel: "STANDARD" } }, tx);
        grad = true;
      }
    }
    await syncActiveDealCount(d.channelId, tx);
    return grad;
  });

  await notify({
    userId: d.channel.ownerId,
    type: "DEAL_APPROVED",
    title: `Your deal is live: ${d.title}`.slice(0, 160),
    body: graduated ? "Your next deals will publish straight away, without waiting for review." : "Buyers can find it now.",
    href: `/deals/${dealPathSegment(d.slug, d.shortId)}`,
    dedupeKey: `approved:${d.id}:${now.getTime()}`,
  }).catch((e) => console.error("[moderation] notify", e));
  invalidateDeal(d.shortId, d.channel.handle);
  if (!d.firstPublishedAt) await fanOutNewDeal(d.id).catch((e) => console.error("[moderation] fan-out", e));
  return { graduated };
}

export async function rejectDeal(actor: Actor, dealId: string, input: { reason: RejectionReason; message?: string; note?: string }, now = new Date()) {
  const d = await pendingDeal(dealId);
  if (!canModerator("reject", d.status)) throw new AppError("CONFLICT", "This deal isn't waiting for review any more.");
  if (d.authorId === actor.id || d.channel.ownerId === actor.id) throw new AppError("FORBIDDEN", "You can't review your own deal.");
  const explanation = [REJECTION_REASONS[input.reason], input.message?.trim()].filter(Boolean).join(" ").slice(0, 1000);

  await db.$transaction(async (tx) => {
    const { count } = await tx.deal.updateMany({ where: { id: d.id, status: "PENDING_REVIEW" }, data: { status: "REJECTED", statusChangedAt: now, rejectionReason: explanation } });
    if (!count) throw new AppError("CONFLICT", "Someone else just reviewed this deal.");
    const action = await tx.moderationAction.create({ data: { actorId: actor.id, type: "REJECT_DEAL", dealId: d.id, channelId: d.channelId, targetUserId: d.channel.ownerId, reasonCode: input.reason, publicMessage: explanation, internalNote: input.note?.slice(0, 2000) } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "moderation.reject_deal", entityType: "Deal", entityId: d.id, before: { status: "PENDING_REVIEW" }, after: { status: "REJECTED", reason: input.reason, moderationActionId: action.id } }, tx);
    await syncActiveDealCount(d.channelId, tx);
  });

  await notify({
    userId: d.channel.ownerId,
    type: "DEAL_REJECTED",
    title: `Your deal needs changes: ${d.title}`.slice(0, 160),
    body: explanation,
    href: `/business/deals/${d.id}/edit`,
    dedupeKey: `rejected:${d.id}:${now.getTime()}`,
  }).catch((e) => console.error("[moderation] notify", e));
  invalidateDeal(d.shortId, d.channel.handle);
}
