"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { REJECTION_REASONS, type RejectionReason } from "@/lib/deals/risk";
import { runAction } from "@/server/actions";
import { requirePermission } from "@/server/auth/guards";
import { enforceRateLimit } from "@/server/ratelimit";
import { approveDeal, rejectDeal } from "./service";

const dealId = z.string().min(1).max(40);

export async function approveDealAction(input: unknown) {
  return runAction(z.object({ dealId, note: z.string().max(2000).optional() }), input, async ({ dealId, note }) => {
    const { actor } = await requirePermission("DEALS_MODERATE");
    await enforceRateLimit("moderation.decide", actor.id);
    const r = await approveDeal(actor, dealId, note);
    refresh();
    return r;
  });
}

export async function rejectDealAction(input: unknown) {
  return runAction(
    z.object({ dealId, reason: z.enum(Object.keys(REJECTION_REASONS) as [RejectionReason, ...RejectionReason[]]), message: z.string().max(600).optional(), note: z.string().max(2000).optional() }),
    input,
    async ({ dealId, reason, message, note }) => {
      const { actor } = await requirePermission("DEALS_MODERATE");
      await enforceRateLimit("moderation.decide", actor.id);
      await rejectDeal(actor, dealId, { reason, message, note });
      refresh();
    },
  );
}
