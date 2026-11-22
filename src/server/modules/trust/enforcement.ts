import "server-only";
import type { Prisma, TrustLevel } from "@/generated/prisma/client";
import { canModerator } from "@/lib/deals/lifecycle";
import { AppError } from "@/lib/errors";
import { ACCOUNT_REASONS, REMOVAL_REASONS, suspensionLabel, type AccountReason, type RemovalReason, type SuspensionDays } from "@/lib/moderation/policy";
import { dealPathSegment } from "@/lib/slug";
import { canActOnUser, canSuspendUser, hasPermission, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db, type Tx } from "@/server/db/client";
import { invalidateDeal, syncActiveDealCount } from "@/server/modules/deals/manage";
import { notify } from "@/server/modules/notifications/service";

/*
 * Enforcement actions (Phase 8). Each one: permission + hierarchy check, a
 * conditional write (so two moderators can't race), a ModerationAction row
 * (the member-visible record they can appeal), an audit row, a notification
 * and cache invalidation. Callers pass an already-loaded Actor.
 */

type Common = { note?: string; reportIds?: string[] };
const STANDING = "/dashboard/standing";

function need(actor: Actor, ok: boolean) {
  if (!ok) throw new AppError("FORBIDDEN");
}

async function resolveReports(tx: Tx, ids: string[] | undefined, actionId: string, now: Date) {
  if (!ids?.length) return;
  await tx.report.updateMany({ where: { id: { in: ids }, status: { in: ["OPEN", "IN_REVIEW"] } }, data: { status: "ACTIONED", resolutionId: actionId, resolvedAt: now } });
}

function safeNotify(input: Parameters<typeof notify>[0]) {
  return notify(input).catch((e) => console.error("[trust] notify", e));
}

// ---------------------------------------------------------------- deals

export async function removeDeal(actor: Actor, dealId: string, input: Common & { reason: RemovalReason; message?: string }, now = new Date()) {
  need(actor, hasPermission(actor, "DEALS_REMOVE"));
  const d = await db.deal.findFirst({ where: { id: dealId, deletedAt: null }, select: { id: true, status: true, title: true, shortId: true, channelId: true, channel: { select: { handle: true, ownerId: true } } } });
  if (!d) throw new AppError("NOT_FOUND");
  if (!canModerator("remove", d.status)) throw new AppError("CONFLICT", "This deal can't be removed in its current state.");
  if (d.channel.ownerId === actor.id) throw new AppError("FORBIDDEN", "You can't moderate your own channel.");
  const publicMessage = [REMOVAL_REASONS[input.reason], input.message?.trim()].filter(Boolean).join(" ").slice(0, 1000);

  const actionId = await db.$transaction(async (tx) => {
    const { count } = await tx.deal.updateMany({ where: { id: d.id, status: d.status }, data: { status: "REMOVED", statusChangedAt: now, rejectionReason: publicMessage } });
    if (!count) throw new AppError("CONFLICT", "This deal just changed. Refresh and try again.");
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "REMOVE_DEAL", dealId: d.id, channelId: d.channelId, targetUserId: d.channel.ownerId, reasonCode: input.reason, publicMessage, internalNote: input.note?.slice(0, 2000), metadata: { from: d.status } } });
    await resolveReports(tx, input.reportIds, a.id, now);
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "deal.remove", entityType: "Deal", entityId: d.id, before: { status: d.status }, after: { status: "REMOVED", reason: input.reason, moderationActionId: a.id } }, tx);
    await syncActiveDealCount(d.channelId, tx);
    return a.id;
  });
  await safeNotify({ userId: d.channel.ownerId, type: "DEAL_REMOVED", title: `Your deal was removed: ${d.title}`.slice(0, 160), body: `${publicMessage} You can appeal within 30 days.`, href: STANDING, dedupeKey: `removed:${actionId}` });
  invalidateDeal(d.shortId, d.channel.handle);
  return { actionId };
}

/** Put a removed deal back (moderator decision or overturned appeal). Expired deals come back as expired. */
export async function restoreDeal(actor: Actor, dealId: string, input: Common & { viaAppealId?: string } = {}, now = new Date(), client?: Tx) {
  need(actor, hasPermission(actor, "DEALS_REMOVE") || Boolean(input.viaAppealId));
  const run = async (tx: Tx) => {
    const d = await tx.deal.findFirst({ where: { id: dealId, deletedAt: null }, select: { id: true, status: true, title: true, slug: true, shortId: true, expiresAt: true, channelId: true, channel: { select: { handle: true, ownerId: true } } } });
    if (!d) throw new AppError("NOT_FOUND");
    if (!canModerator("reinstate", d.status)) throw new AppError("CONFLICT", "This deal isn't removed.");
    const next = d.expiresAt && d.expiresAt <= now ? "EXPIRED" : "PUBLISHED";
    await tx.deal.update({ where: { id: d.id }, data: { status: next, statusChangedAt: now, rejectionReason: null, ...(next === "PUBLISHED" ? { publishedAt: now } : {}) } });
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "RESTORE_DEAL", dealId: d.id, channelId: d.channelId, targetUserId: d.channel.ownerId, reasonCode: input.viaAppealId ? "appeal_overturned" : "restored", internalNote: input.note?.slice(0, 2000) } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "deal.restore", entityType: "Deal", entityId: d.id, before: { status: "REMOVED" }, after: { status: next, moderationActionId: a.id, appealId: input.viaAppealId } }, tx);
    await syncActiveDealCount(d.channelId, tx);
    return d;
  };
  const d = client ? await run(client) : await db.$transaction(run);
  if (!input.viaAppealId) await safeNotify({ userId: d.channel.ownerId, type: "MODERATION_WARNING", title: `Your deal is back: ${d.title}`.slice(0, 160), body: "A moderator restored this deal.", href: `/deals/${dealPathSegment(d.slug, d.shortId)}`, dedupeKey: `restored:${d.id}:${now.getTime()}` });
  invalidateDeal(d.shortId, d.channel.handle);
}

// ---------------------------------------------------------------- users

async function targetUser(id: string) {
  const u = await db.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, platformRole: true, status: true, suspendedUntil: true, channels: { where: { deletedAt: null }, select: { id: true, handle: true, status: true } } } });
  if (!u) throw new AppError("NOT_FOUND");
  return u;
}

export async function warnUser(actor: Actor, userId: string, input: Common & { reason: AccountReason; message: string }, now = new Date()) {
  const u = await targetUser(userId);
  need(actor, (hasPermission(actor, "USERS_SUSPEND") || hasPermission(actor, "REPORTS_REVIEW")) && canActOnUser(actor, u));
  const publicMessage = `${ACCOUNT_REASONS[input.reason]}. ${input.message.trim()}`.slice(0, 1000);
  const actionId = await db.$transaction(async (tx) => {
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "WARN_USER", targetUserId: u.id, channelId: u.channels[0]?.id ?? null, reasonCode: input.reason, publicMessage, internalNote: input.note?.slice(0, 2000) } });
    await resolveReports(tx, input.reportIds, a.id, now);
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "user.warn", entityType: "User", entityId: u.id, after: { reason: input.reason, moderationActionId: a.id } }, tx);
    return a.id;
  });
  await safeNotify({ userId: u.id, type: "MODERATION_WARNING", title: "You received a warning from Outlert", body: publicMessage, href: STANDING, dedupeKey: `warn:${actionId}` });
  return { actionId };
}

/**
 * Suspend (timed) or ban (`days: null` + `ban`) a member. Their sessions end
 * immediately; their channels can optionally be suspended too so listings disappear.
 */
export async function suspendUser(actor: Actor, userId: string, input: Common & { reason: AccountReason; message?: string; days: SuspensionDays; ban?: boolean; suspendChannels?: boolean }, now = new Date()) {
  const u = await targetUser(userId);
  need(actor, canSuspendUser(actor, u));
  if (input.suspendChannels) need(actor, hasPermission(actor, "CHANNELS_SUSPEND"));
  const status = input.ban ? "BANNED" : "SUSPENDED";
  const until = input.ban || input.days === null ? null : new Date(now.getTime() + input.days * 86_400_000);
  const publicMessage = [ACCOUNT_REASONS[input.reason], input.message?.trim()].filter(Boolean).join(". ").slice(0, 1000);

  const actionId = await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { status, suspendedUntil: until } });
    await tx.session.deleteMany({ where: { userId: u.id } });
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "SUSPEND_USER", targetUserId: u.id, reasonCode: input.reason, publicMessage, internalNote: input.note?.slice(0, 2000), metadata: { from: u.status, until: until?.toISOString() ?? null, ban: Boolean(input.ban), channels: input.suspendChannels ? u.channels.filter((c) => c.status === "ACTIVE").map((c) => c.id) : [] } } });
    if (input.suspendChannels) {
      for (const c of u.channels.filter((c) => c.status === "ACTIVE")) {
        await tx.channel.update({ where: { id: c.id }, data: { status: "SUSPENDED" } });
        await tx.moderationAction.create({ data: { actorId: actor.id, type: "SUSPEND_CHANNEL", channelId: c.id, targetUserId: u.id, reasonCode: input.reason, publicMessage, metadata: { viaUserAction: a.id } } });
      }
    }
    await resolveReports(tx, input.reportIds, a.id, now);
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: input.ban ? "user.ban" : "user.suspend", entityType: "User", entityId: u.id, before: { status: u.status }, after: { status, until, channelsSuspended: Boolean(input.suspendChannels), moderationActionId: a.id } }, tx);
    return a.id;
  });
  // In-app notice is waiting for them when access returns; email goes out now.
  await safeNotify({ userId: u.id, type: "MODERATION_WARNING", title: input.ban ? "Your Outlert account has been closed" : `Your Outlert account is suspended (${suspensionLabel(input.days).toLowerCase()})`, body: `${publicMessage}. Reply to this email to appeal.`, href: STANDING, dedupeKey: `suspend:${actionId}` });
  for (const c of u.channels) invalidateDeal(null, c.handle);
  return { actionId };
}

export async function reinstateUser(actor: Actor, userId: string, input: Common & { viaAppealId?: string } = {}, now = new Date()) {
  const u = await targetUser(userId);
  need(actor, canSuspendUser(actor, u));
  if (u.status === "ACTIVE") throw new AppError("CONFLICT", "This account isn't suspended.");
  // Channels suspended together with the account come back with it.
  const last = await db.moderationAction.findFirst({ where: { targetUserId: u.id, type: "SUSPEND_USER" }, orderBy: { createdAt: "desc" }, select: { metadata: true } });
  const channelIds = ((last?.metadata as { channels?: string[] } | null)?.channels ?? []).filter((id) => u.channels.some((c) => c.id === id && c.status === "SUSPENDED"));
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { status: "ACTIVE", suspendedUntil: null } });
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "REINSTATE_USER", targetUserId: u.id, reasonCode: input.viaAppealId ? "appeal_overturned" : "reinstated", internalNote: input.note?.slice(0, 2000) } });
    for (const id of channelIds) {
      await tx.channel.update({ where: { id }, data: { status: "ACTIVE" } });
      await tx.moderationAction.create({ data: { actorId: actor.id, type: "REINSTATE_CHANNEL", channelId: id, targetUserId: u.id, reasonCode: "with_account" } });
    }
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "user.reinstate", entityType: "User", entityId: u.id, before: { status: u.status }, after: { status: "ACTIVE", channelsRestored: channelIds.length, moderationActionId: a.id } }, tx);
  });
  await safeNotify({ userId: u.id, type: "MODERATION_WARNING", title: "Your Outlert account is active again", body: "You can sign in and use Outlert as normal.", href: STANDING, dedupeKey: `reinstate:${u.id}:${now.getTime()}` });
  for (const c of u.channels) invalidateDeal(null, c.handle);
}

/** Cron: tidy timed suspensions that have ended (access already returned at sign-in/actor load). */
export async function expireSuspensions(now = new Date()) {
  const { count } = await db.user.updateMany({ where: { status: "SUSPENDED", suspendedUntil: { lte: now } }, data: { status: "ACTIVE", suspendedUntil: null } });
  return { reinstated: count };
}

// ---------------------------------------------------------------- channels

async function targetChannel(id: string) {
  const c = await db.channel.findFirst({ where: { id, deletedAt: null }, select: { id: true, handle: true, name: true, status: true, trustLevel: true, verificationStatus: true, ownerId: true, owner: { select: { id: true, platformRole: true } } } });
  if (!c) throw new AppError("NOT_FOUND");
  return c;
}

export async function suspendChannel(actor: Actor, channelId: string, input: Common & { reason: AccountReason; message?: string }, now = new Date()) {
  const c = await targetChannel(channelId);
  need(actor, hasPermission(actor, "CHANNELS_SUSPEND") && canActOnUser(actor, c.owner));
  if (c.status !== "ACTIVE") throw new AppError("CONFLICT", "This channel isn't active.");
  const publicMessage = [ACCOUNT_REASONS[input.reason], input.message?.trim()].filter(Boolean).join(". ").slice(0, 1000);
  const actionId = await db.$transaction(async (tx) => {
    const { count } = await tx.channel.updateMany({ where: { id: c.id, status: "ACTIVE" }, data: { status: "SUSPENDED" } });
    if (!count) throw new AppError("CONFLICT", "This channel just changed. Refresh and try again.");
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "SUSPEND_CHANNEL", channelId: c.id, targetUserId: c.ownerId, reasonCode: input.reason, publicMessage, internalNote: input.note?.slice(0, 2000) } });
    await resolveReports(tx, input.reportIds, a.id, now);
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.suspend", entityType: "Channel", entityId: c.id, before: { status: "ACTIVE" }, after: { status: "SUSPENDED", reason: input.reason, moderationActionId: a.id } }, tx);
    return a.id;
  });
  await safeNotify({ userId: c.ownerId, type: "MODERATION_WARNING", title: `Your channel @${c.handle} is suspended`, body: `${publicMessage}. Your deals are hidden while it's suspended. You can appeal from your account standing page.`, href: STANDING, dedupeKey: `chsuspend:${actionId}` });
  invalidateDeal(null, c.handle);
  return { actionId };
}

export async function reinstateChannel(actor: Actor, channelId: string, input: Common & { viaAppealId?: string } = {}, now = new Date(), client?: Tx) {
  const c = await targetChannel(channelId);
  need(actor, (hasPermission(actor, "CHANNELS_SUSPEND") && canActOnUser(actor, c.owner)) || Boolean(input.viaAppealId));
  if (c.status !== "SUSPENDED") throw new AppError("CONFLICT", "This channel isn't suspended.");
  const run = async (tx: Tx) => {
    await tx.channel.update({ where: { id: c.id }, data: { status: "ACTIVE" } });
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "REINSTATE_CHANNEL", channelId: c.id, targetUserId: c.ownerId, reasonCode: input.viaAppealId ? "appeal_overturned" : "reinstated", internalNote: input.note?.slice(0, 2000) } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.reinstate", entityType: "Channel", entityId: c.id, before: { status: "SUSPENDED" }, after: { status: "ACTIVE", moderationActionId: a.id, appealId: input.viaAppealId } }, tx);
  };
  if (client) await run(client);
  else await db.$transaction(run);
  if (!input.viaAppealId) await safeNotify({ userId: c.ownerId, type: "MODERATION_WARNING", title: `Your channel @${c.handle} is active again`, body: "Your live deals are visible again.", href: `/channels/${c.handle}`, dedupeKey: `chreinstate:${c.id}:${now.getTime()}` });
  invalidateDeal(null, c.handle);
}

export async function setTrustLevel(actor: Actor, channelId: string, input: Common & { level: TrustLevel; reason?: string; viaAppealId?: string }, _now = new Date(), client?: Tx) {
  const c = await targetChannel(channelId);
  need(actor, (hasPermission(actor, "CHANNELS_REVIEW") && canActOnUser(actor, c.owner)) || Boolean(input.viaAppealId));
  if (c.trustLevel === input.level) return;
  const run = async (tx: Tx) => {
    await tx.channel.update({ where: { id: c.id }, data: { trustLevel: input.level } });
    const a = await tx.moderationAction.create({
      data: {
        actorId: actor.id,
        type: "CHANGE_TRUST_LEVEL",
        channelId: c.id,
        targetUserId: c.ownerId,
        reasonCode: input.viaAppealId ? "appeal_overturned" : "manual",
        publicMessage: input.level === "RESTRICTED" ? (input.reason?.trim() || "Your deals will be checked by our team before they go live.").slice(0, 1000) : null,
        internalNote: input.note?.slice(0, 2000),
        metadata: { from: c.trustLevel, to: input.level } satisfies Prisma.InputJsonValue,
      },
    });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "channel.trust_level", entityType: "Channel", entityId: c.id, before: { trustLevel: c.trustLevel }, after: { trustLevel: input.level, moderationActionId: a.id } }, tx);
    return a.id;
  };
  const actionId = client ? await run(client) : await db.$transaction(run);
  if (input.level === "RESTRICTED") await safeNotify({ userId: c.ownerId, type: "MODERATION_WARNING", title: `New deals from @${c.handle} will be reviewed first`, body: input.reason?.trim() || "Our team will check your deals before they go live. You can appeal from your account standing page.", href: STANDING, dedupeKey: `trust:${actionId}` });
  invalidateDeal(null, c.handle);
}

export async function setVerification(actor: Actor, channelId: string, input: Common & { verified: boolean; message?: string; viaAppealId?: string }, now = new Date(), client?: Tx) {
  const c = await targetChannel(channelId);
  need(actor, hasPermission(actor, "VERIFICATIONS_DECIDE") || Boolean(input.viaAppealId));
  if (c.ownerId === actor.id) throw new AppError("FORBIDDEN", "You can't verify your own channel.");
  const next = input.verified ? "VERIFIED" : "REVOKED";
  if (c.verificationStatus === next) return;
  const run = async (tx: Tx) => {
    await tx.channel.update({ where: { id: c.id }, data: { verificationStatus: next, verifiedAt: input.verified ? now : null } });
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: input.verified ? "VERIFY_CHANNEL" : "REVOKE_VERIFICATION", channelId: c.id, targetUserId: c.ownerId, reasonCode: input.viaAppealId ? "appeal_overturned" : "manual", publicMessage: input.message?.trim().slice(0, 1000) || null, internalNote: input.note?.slice(0, 2000), metadata: { from: c.verificationStatus } } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: input.verified ? "channel.verify" : "channel.revoke_verification", entityType: "Channel", entityId: c.id, before: { verificationStatus: c.verificationStatus }, after: { verificationStatus: next, moderationActionId: a.id } }, tx);
  };
  if (client) await run(client);
  else await db.$transaction(run);
  await safeNotify({ userId: c.ownerId, type: "VERIFICATION_DECISION", title: input.verified ? `@${c.handle} is now verified` : `The verified badge was removed from @${c.handle}`, body: input.verified ? "Buyers now see a verified badge on your channel and deals." : input.message?.trim() || "Contact support if you think this is a mistake.", href: input.verified ? `/channels/${c.handle}` : STANDING, dedupeKey: `verify:${c.id}:${now.getTime()}` });
  invalidateDeal(null, c.handle);
}
