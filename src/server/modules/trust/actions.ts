"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { ACCOUNT_REASONS, REMOVAL_REASONS, REPORT_REASONS } from "@/lib/moderation/policy";
import { runAction } from "@/server/actions";
import { requireChannelOwner, requireOwner, requirePermission, requireUser } from "@/server/auth/guards";
import { enforceRateLimit } from "@/server/ratelimit";
import { createCategory, moveCategory, updateCategory } from "@/server/modules/admin/categories";
import { addAdmin, changeRole, setPermissions } from "@/server/modules/admin/team";
import { updateSetting } from "@/server/modules/settings/service";
import { decideAppeal, submitAppeal } from "./appeals";
import { reinstateChannel, reinstateUser, removeDeal, restoreDeal, setTrustLevel, setVerification, suspendChannel, suspendUser, warnUser } from "./enforcement";
import { dismissReports, reportersOf, submitReport, tellReporters } from "./reports";
import { decideVerification, revealRegistration, submitVerification } from "./verification";

const id = z.string().min(1).max(40);
const keys = <T extends Record<string, unknown>>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);
const note = z.string().max(2000).optional();
const ids = z.array(id).max(200).optional();

/** Refresh the current page; ignore when there's no request scope (tests). */
function done<T>(v: T): T {
  try {
    refresh();
  } catch {
    // no router scope
  }
  return v;
}

// --------------------------------------------------------------- members

export async function reportAction(input: unknown) {
  return runAction(
    z.object({ dealId: id.optional(), channelId: id.optional(), reason: keys(REPORT_REASONS), details: z.string().max(2000).optional() }).refine((v) => Boolean(v.dealId) !== Boolean(v.channelId), "Choose what to report."),
    input,
    async ({ dealId, channelId, reason, details }) => {
      const { actor } = await requireUser();
      await enforceRateLimit("report.create", actor.id);
      return submitReport(actor.id, dealId ? { dealId } : { channelId: channelId! }, { reason, details });
    },
  );
}

export async function appealAction(input: unknown) {
  return runAction(z.object({ actionId: id, message: z.string().min(1).max(2000) }), input, async ({ actionId, message }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("appeal.create", actor.id);
    return done(await submitAppeal(actor.id, actionId, message));
  });
}

// --------------------------------------------------------------- reports & deals

export async function dismissReportsAction(input: unknown) {
  return runAction(z.object({ reportIds: z.array(id).min(1).max(200), note }), input, async ({ reportIds, note }) => {
    const { actor } = await requirePermission("REPORTS_REVIEW");
    await enforceRateLimit("moderation.decide", actor.id);
    return done(await dismissReports(actor, reportIds, note));
  });
}

async function closeLoop(reportIds: string[] | undefined) {
  if (reportIds?.length) await tellReporters(await reportersOf(reportIds), true);
}

export async function removeDealAction(input: unknown) {
  return runAction(z.object({ dealId: id, reason: keys(REMOVAL_REASONS), message: z.string().max(600).optional(), note, reportIds: ids }), input, async (v) => {
    const { actor } = await requirePermission("DEALS_REMOVE");
    await enforceRateLimit("moderation.decide", actor.id);
    const r = await removeDeal(actor, v.dealId, v);
    await closeLoop(v.reportIds);
    return done(r);
  });
}

export async function restoreDealAction(input: unknown) {
  return runAction(z.object({ dealId: id, note }), input, async ({ dealId, note }) => {
    const { actor } = await requirePermission("DEALS_REMOVE");
    await enforceRateLimit("moderation.decide", actor.id);
    return done(await restoreDeal(actor, dealId, { note }));
  });
}

// --------------------------------------------------------------- users

export async function warnUserAction(input: unknown) {
  return runAction(z.object({ userId: id, reason: keys(ACCOUNT_REASONS), message: z.string().min(10).max(600), note, reportIds: ids }), input, async (v) => {
    const { actor } = await requireUser();
    await enforceRateLimit("admin.write", actor.id);
    const r = await warnUser(actor, v.userId, v);
    await closeLoop(v.reportIds);
    return done(r);
  });
}

export async function suspendUserAction(input: unknown) {
  return runAction(
    z.object({ userId: id, reason: keys(ACCOUNT_REASONS), message: z.string().max(600).optional(), days: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(30), z.null()]), ban: z.boolean().optional(), suspendChannels: z.boolean().optional(), note, reportIds: ids }),
    input,
    async (v) => {
      const { actor } = await requirePermission("USERS_SUSPEND");
      await enforceRateLimit("admin.write", actor.id);
      const r = await suspendUser(actor, v.userId, v);
      await closeLoop(v.reportIds);
      return done(r);
    },
  );
}

export async function reinstateUserAction(input: unknown) {
  return runAction(z.object({ userId: id, note }), input, async ({ userId, note }) => {
    const { actor } = await requirePermission("USERS_SUSPEND");
    await enforceRateLimit("admin.write", actor.id);
    return done(await reinstateUser(actor, userId, { note }));
  });
}

// --------------------------------------------------------------- channels

export async function suspendChannelAction(input: unknown) {
  return runAction(z.object({ channelId: id, reason: keys(ACCOUNT_REASONS), message: z.string().max(600).optional(), note, reportIds: ids }), input, async (v) => {
    const { actor } = await requirePermission("CHANNELS_SUSPEND");
    await enforceRateLimit("admin.write", actor.id);
    const r = await suspendChannel(actor, v.channelId, v);
    await closeLoop(v.reportIds);
    return done(r);
  });
}

export async function reinstateChannelAction(input: unknown) {
  return runAction(z.object({ channelId: id, note }), input, async ({ channelId, note }) => {
    const { actor } = await requirePermission("CHANNELS_SUSPEND");
    await enforceRateLimit("admin.write", actor.id);
    return done(await reinstateChannel(actor, channelId, { note }));
  });
}

export async function trustLevelAction(input: unknown) {
  return runAction(z.object({ channelId: id, level: z.enum(["NEW", "STANDARD", "TRUSTED", "RESTRICTED"]), reason: z.string().max(600).optional(), note }), input, async (v) => {
    const { actor } = await requirePermission("CHANNELS_REVIEW");
    await enforceRateLimit("admin.write", actor.id);
    return done(await setTrustLevel(actor, v.channelId, v));
  });
}

export async function verificationAction(input: unknown) {
  return runAction(z.object({ channelId: id, verified: z.boolean(), message: z.string().max(600).optional(), note }), input, async (v) => {
    const { actor } = await requirePermission("VERIFICATIONS_DECIDE");
    await enforceRateLimit("admin.write", actor.id);
    return done(await setVerification(actor, v.channelId, v));
  });
}

// --------------------------------------------------------------- appeals

export async function decideAppealAction(input: unknown) {
  return runAction(z.object({ appealId: id, decision: z.enum(["uphold", "overturn"]), note: z.string().min(1).max(1000) }), input, async (v) => {
    const { actor } = await requirePermission("APPEALS_DECIDE");
    await enforceRateLimit("moderation.decide", actor.id);
    return done(await decideAppeal(actor, v.appealId, v));
  });
}

// --------------------------------------------------------------- owner

const perms = z.array(z.string().max(40)).max(20);

export async function addAdminAction(input: unknown) {
  return runAction(z.object({ email: z.email().max(254), permissions: perms }), input, async ({ email, permissions }) => {
    const { actor } = await requireOwner();
    await enforceRateLimit("admin.write", actor.id);
    return done(await addAdmin(actor, email, permissions));
  });
}

export async function setPermissionsAction(input: unknown) {
  return runAction(z.object({ userId: id, permissions: perms }), input, async ({ userId, permissions }) => {
    const { actor } = await requireOwner();
    await enforceRateLimit("admin.write", actor.id);
    return done(await setPermissions(actor, userId, permissions));
  });
}

export async function changeRoleAction(input: unknown) {
  return runAction(z.object({ userId: id, role: z.enum(["USER", "ADMIN", "OWNER"]) }), input, async ({ userId, role }) => {
    const { actor } = await requireOwner();
    await enforceRateLimit("admin.write", actor.id);
    return done(await changeRole(actor, userId, role));
  });
}

export async function updateSettingAction(input: unknown) {
  return runAction(z.object({ key: z.string().max(80), value: z.union([z.number(), z.string().max(20)]) }), input, async ({ key, value }) => {
    const { actor } = await requireOwner();
    await enforceRateLimit("admin.write", actor.id);
    return done(await updateSetting(actor.id, "OWNER", key, value));
  });
}

// --------------------------------------------------------------- verification

export async function submitVerificationAction(input: unknown) {
  return runAction(z.object({ legalName: z.string().max(200), registrationNumber: z.string().max(80).optional(), documentIds: z.array(id).min(1).max(3) }), input, async (v) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("verification.submit", actor.id);
    return done(await submitVerification(actor, channel.id, v));
  });
}

export async function decideVerificationAction(input: unknown) {
  return runAction(z.object({ requestId: id, approve: z.boolean(), note: z.string().max(1000) }), input, async ({ requestId, approve, note }) => {
    const { actor } = await requirePermission("VERIFICATIONS_DECIDE");
    await enforceRateLimit("moderation.decide", actor.id);
    return done(await decideVerification(actor, requestId, { approve, note }));
  });
}

export async function revealRegistrationAction(input: unknown) {
  return runAction(z.object({ requestId: id }), input, async ({ requestId }) => {
    const { actor } = await requirePermission("VERIFICATIONS_DECIDE");
    await enforceRateLimit("admin.write", actor.id);
    return revealRegistration(actor, requestId);
  });
}

// --------------------------------------------------------------- categories

const catFields = { name: z.string().max(80), description: z.string().max(400).nullable().optional(), icon: z.string().max(60).nullable().optional() };

export async function createCategoryAction(input: unknown) {
  return runAction(z.object({ ...catFields, parentId: id.nullable().optional() }), input, async (v) => {
    const { actor } = await requirePermission("CATEGORIES_MANAGE");
    await enforceRateLimit("admin.write", actor.id);
    return done(await createCategory(actor, v));
  });
}

export async function updateCategoryAction(input: unknown) {
  return runAction(z.object({ id, ...catFields, isActive: z.boolean() }), input, async ({ id, ...v }) => {
    const { actor } = await requirePermission("CATEGORIES_MANAGE");
    await enforceRateLimit("admin.write", actor.id);
    return done(await updateCategory(actor, id, v));
  });
}

export async function moveCategoryAction(input: unknown) {
  return runAction(z.object({ id, dir: z.enum(["up", "down"]) }), input, async ({ id, dir }) => {
    const { actor } = await requirePermission("CATEGORIES_MANAGE");
    await enforceRateLimit("admin.write", actor.id);
    return done(await moveCategory(actor, id, dir));
  });
}
