import "server-only";
import { AppError } from "@/lib/errors";
import { ACTION_LABEL, APPEALABLE, isAppealable } from "@/lib/moderation/policy";
import { dealPathSegment } from "@/lib/slug";
import { canDecideAppeal, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";
import { getSetting } from "@/server/modules/settings/service";
import { reinstateChannel, restoreDeal, setTrustLevel, setVerification } from "./enforcement";

/*
 * Appeals (Phase 8). A member can appeal an action taken against them once,
 * within `appeals.windowDays`. Someone other than the original moderator
 * decides. Overturning reverses the action where that makes sense.
 */

/** Everything moderators did that affects this member, newest first, for the standing page. */
export async function standingFor(userId: string, now = new Date()) {
  const windowDays = await getSetting<number>("appeals.windowDays");
  const actions = await db.moderationAction.findMany({
    where: { targetUserId: userId, type: { in: ["REMOVE_DEAL", "REJECT_DEAL", "WARN_USER", "SUSPEND_USER", "SUSPEND_CHANNEL", "CHANGE_TRUST_LEVEL", "REVOKE_VERIFICATION", "RESTORE_DEAL", "REINSTATE_USER", "REINSTATE_CHANNEL"] } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      type: true,
      reasonCode: true,
      publicMessage: true,
      metadata: true,
      createdAt: true,
      deal: { select: { id: true, title: true, slug: true, shortId: true, status: true } },
      channel: { select: { handle: true, name: true } },
      appeals: { where: { appellantId: userId }, select: { id: true, status: true, message: true, decisionNote: true, createdAt: true, decidedAt: true } },
    },
  });
  const visible = actions.filter((a) => a.type !== "CHANGE_TRUST_LEVEL" || (a.metadata as { to?: string } | null)?.to === "RESTRICTED" || (a.metadata as { from?: string } | null)?.from === "RESTRICTED");
  const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, suspendedUntil: true } });
  const restricted = await db.channel.findFirst({ where: { ownerId: userId, deletedAt: null, OR: [{ trustLevel: "RESTRICTED" }, { status: "SUSPENDED" }] }, select: { handle: true, trustLevel: true, status: true } });
  const since = new Date(now.getTime() - 365 * 86_400_000);
  const strikes = actions.filter((a) => ["REMOVE_DEAL", "WARN_USER", "SUSPEND_CHANNEL", "SUSPEND_USER"].includes(a.type) && a.createdAt > since && !a.appeals.some((p) => p.status === "OVERTURNED")).length;

  return {
    windowDays,
    account: { status: user?.status ?? "ACTIVE", suspendedUntil: user?.suspendedUntil?.toISOString() ?? null },
    channel: restricted,
    strikes,
    items: visible.map((a) => {
      const appeal = a.appeals[0] ?? null;
      return {
        id: a.id,
        type: a.type,
        label: ACTION_LABEL[a.type],
        message: a.publicMessage,
        at: a.createdAt.toISOString(),
        deal: a.deal ? { title: a.deal.title, href: a.deal.status === "PUBLISHED" ? `/deals/${dealPathSegment(a.deal.slug, a.deal.shortId)}` : `/business/deals/${a.deal.id}/edit`, status: a.deal.status } : null,
        channel: a.channel,
        appeal: appeal ? { status: appeal.status, message: appeal.message, decisionNote: appeal.decisionNote, at: appeal.createdAt.toISOString(), decidedAt: appeal.decidedAt?.toISOString() ?? null } : null,
        canAppeal: !appeal && a.type !== "SUSPEND_USER" && isAppealable(a, windowDays, now),
        appealBy: a.type in APPEALABLE ? new Date(a.createdAt.getTime() + windowDays * 86_400_000).toISOString() : null,
      };
    }),
  };
}

export async function submitAppeal(userId: string, actionId: string, message: string, now = new Date()) {
  const text = message.trim();
  if (text.length < 20) throw new AppError("VALIDATION", "Tell us a little more (at least 20 characters).", { fieldErrors: { message: ["Tell us a little more (at least 20 characters)."] } });
  const a = await db.moderationAction.findUnique({ where: { id: actionId }, select: { id: true, type: true, createdAt: true, metadata: true, targetUserId: true, actorId: true } });
  if (!a || a.targetUserId !== userId) throw new AppError("NOT_FOUND");
  const windowDays = await getSetting<number>("appeals.windowDays");
  if (!isAppealable(a, windowDays, now)) throw new AppError("CONFLICT", "This decision can no longer be appealed.");
  try {
    const appeal = await db.appeal.create({ data: { moderationActionId: a.id, appellantId: userId, message: text.slice(0, 2000) } });
    await writeAudit({ actorId: userId, action: "appeal.submit", entityType: "ModerationAction", entityId: a.id, after: { appealId: appeal.id } });
    return { id: appeal.id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new AppError("CONFLICT", "You've already appealed this decision.");
    throw e;
  }
}

export async function appealQueue(opts: { status?: "OPEN" | "UPHELD" | "OVERTURNED"; page?: number; pageSize?: number } = {}) {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  const where = { status: opts.status ?? "OPEN" } as const;
  const [rows, total] = await Promise.all([
    db.appeal.findMany({
      where,
      orderBy: { createdAt: opts.status && opts.status !== "OPEN" ? "desc" : "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        status: true,
        message: true,
        decisionNote: true,
        createdAt: true,
        decidedAt: true,
        appellant: { select: { id: true, name: true, email: true } },
        reviewer: { select: { name: true } },
        action: {
          select: {
            id: true,
            type: true,
            reasonCode: true,
            publicMessage: true,
            internalNote: true,
            createdAt: true,
            actorId: true,
            actor: { select: { name: true } },
            deal: { select: { id: true, title: true, slug: true, shortId: true, status: true } },
            channel: { select: { id: true, handle: true, name: true, trustLevel: true, status: true } },
          },
        },
      },
    }),
    db.appeal.count({ where }),
  ]);
  return { items: rows, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function decideAppeal(actor: Actor, appealId: string, input: { decision: "uphold" | "overturn"; note: string }, now = new Date()) {
  const appeal = await db.appeal.findUnique({ where: { id: appealId }, select: { id: true, status: true, appellantId: true, action: { select: { id: true, type: true, actorId: true, dealId: true, channelId: true, metadata: true } } } });
  if (!appeal) throw new AppError("NOT_FOUND");
  if (!canDecideAppeal(actor, appeal.action.actorId)) throw new AppError("FORBIDDEN", "Appeals must be decided by someone other than the moderator who took the action.");
  if (appeal.appellantId === actor.id) throw new AppError("FORBIDDEN");
  if (appeal.status !== "OPEN") throw new AppError("CONFLICT", "This appeal was already decided.");
  const note = input.note.trim().slice(0, 1000);
  if (!note) throw new AppError("VALIDATION", "Explain the decision to the member.", { fieldErrors: { note: ["Explain the decision to the member."] } });
  const overturn = input.decision === "overturn";
  const a = appeal.action;

  await db.$transaction(async (tx) => {
    const { count } = await tx.appeal.updateMany({ where: { id: appeal.id, status: "OPEN" }, data: { status: overturn ? "OVERTURNED" : "UPHELD", reviewerId: actor.id, decisionNote: note, decidedAt: now } });
    if (!count) throw new AppError("CONFLICT", "Someone else just decided this appeal.");
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: overturn ? "appeal.overturn" : "appeal.uphold", entityType: "Appeal", entityId: appeal.id, after: { moderationActionId: a.id, type: a.type } }, tx);
  });

  // Reverse the original action (outside the appeal tx so each reversal keeps its own audit trail).
  if (overturn) {
    const meta = (a.metadata ?? {}) as { from?: string };
    const via = { viaAppealId: appeal.id };
    if (a.type === "REMOVE_DEAL" && a.dealId) await restoreDeal(actor, a.dealId, via, now).catch(ignoreConflict);
    if (a.type === "SUSPEND_CHANNEL" && a.channelId) await reinstateChannel(actor, a.channelId, via, now).catch(ignoreConflict);
    if (a.type === "CHANGE_TRUST_LEVEL" && a.channelId) await setTrustLevel(actor, a.channelId, { ...via, level: meta.from === "TRUSTED" ? "TRUSTED" : meta.from === "NEW" ? "NEW" : "STANDARD" }, now);
    if (a.type === "REVOKE_VERIFICATION" && a.channelId) await setVerification(actor, a.channelId, { ...via, verified: true }, now);
    // REJECT_DEAL: the seller may resubmit; WARN_USER: the strike no longer counts.
  }

  await notify({
    userId: appeal.appellantId,
    type: "MODERATION_WARNING",
    title: overturn ? "Your appeal was successful" : "Your appeal was reviewed",
    body: overturn ? `We've reversed our decision. ${note}` : `We're keeping our decision. ${note}`,
    href: "/dashboard/standing",
    dedupeKey: `appeal:${appeal.id}`,
  }).catch((e) => console.error("[appeals] notify", e));
}

function ignoreConflict(e: unknown) {
  if (e instanceof AppError && e.code === "CONFLICT") return;
  throw e;
}

export function openAppealCount() {
  return db.appeal.count({ where: { status: "OPEN" } });
}
