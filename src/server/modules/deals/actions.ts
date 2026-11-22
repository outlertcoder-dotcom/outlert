"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { runAction } from "@/server/actions";
import { getViewer, requireUser } from "@/server/auth/guards";
import { clientIp } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { AppError } from "@/lib/errors";
import { clearHistory, removeFromHistory, revealContact, setSaved } from "./engagement";
import { changeDealStatus, duplicateDeal, saveDeal } from "./manage";

const dealId = z.string().min(1).max(40);

export async function setSavedAction(input: unknown) {
  return runAction(z.object({ dealId, saved: z.boolean() }), input, async ({ dealId, saved }) => {
    const { viewer } = await requireUser();
    await enforceRateLimit("deal.save", viewer.id);
    return setSaved(viewer.id, dealId, saved);
  });
}

export async function revealContactAction(input: unknown) {
  return runAction(z.object({ dealId }), input, async ({ dealId }) => {
    const viewer = await getViewer();
    const key = viewer?.id ?? clientIp(new Request("http://x", { headers: await headers() }));
    await enforceRateLimit("deal.contact", key);
    return revealContact(dealId, viewer?.id ?? null);
  });
}

export async function clearHistoryAction() {
  return runAction(z.object({}), {}, async () => {
    const { viewer } = await requireUser();
    const removed = await clearHistory(viewer.id);
    refresh();
    return { removed };
  });
}

export async function removeFromHistoryAction(input: unknown) {
  return runAction(z.object({ dealId }), input, async ({ dealId }) => {
    const { viewer } = await requireUser();
    await removeFromHistory(viewer.id, dealId);
    refresh();
  });
}

/* ---------------- Phase 6: seller deal management ---------------- */

export async function saveDealAction(input: unknown) {
  return runAction(z.object({ dealId: z.string().max(40).optional(), intent: z.enum(["draft", "publish"]), data: z.unknown() }), input, async ({ dealId, intent, data }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("deal.write", actor.id);
    const r = await saveDeal(actor, { dealId, data, intent });
    refresh();
    return r;
  });
}

export async function changeDealStatusAction(input: unknown) {
  return runAction(
    z.object({ dealId, action: z.enum(["withdraw", "pause", "resume", "archive", "restore", "renew", "delete"]), expiresAt: z.string().max(40).nullable().optional() }),
    input,
    async ({ dealId, action, expiresAt }) => {
      const { actor } = await requireUser();
      await enforceRateLimit("deal.status", actor.id);
      const exp = expiresAt ? new Date(expiresAt) : null;
      if (exp && Number.isNaN(exp.getTime())) throw new AppError("VALIDATION", "Pick a valid end date");
      const r = await changeDealStatus(actor, dealId, action, { expiresAt: exp });
      refresh();
      return r;
    },
  );
}

export async function duplicateDealAction(input: unknown) {
  return runAction(z.object({ dealId }), input, async ({ dealId }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("deal.write", actor.id);
    return duplicateDeal(actor, dealId);
  });
}
