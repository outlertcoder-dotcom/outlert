"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { reviewIdSchema, reviewReplySchema, reviewSchema } from "@/lib/validation/review";
import { runAction } from "@/server/actions";
import { requirePermission, requireUser } from "@/server/auth/guards";
import { enforceRateLimit } from "@/server/ratelimit";
import { deleteOwnReview, dismissReviewFlags, flagReview, hideReview, replyToReview, saveReview } from "./service";

export async function saveReviewAction(input: unknown) {
  return runAction(reviewSchema, input, async (data) => {
    const { actor } = await requireUser();
    await enforceRateLimit("review.write", actor.id);
    const r = await saveReview(actor, data);
    refresh();
    return r;
  });
}

export async function deleteReviewAction(input: unknown) {
  return runAction(z.object({ dealId: z.string().min(1).max(40) }), input, async ({ dealId }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("review.write", actor.id);
    const r = await deleteOwnReview(actor, dealId);
    refresh();
    return r;
  });
}

export async function replyToReviewAction(input: unknown) {
  return runAction(reviewReplySchema, input, async ({ reviewId, reply }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("review.write", actor.id);
    const r = await replyToReview(actor, reviewId, reply);
    refresh();
    return r;
  });
}

export async function flagReviewAction(input: unknown) {
  return runAction(reviewIdSchema, input, async ({ reviewId }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("review.flag", actor.id);
    return flagReview(actor, reviewId);
  });
}

export async function hideReviewAction(input: unknown) {
  return runAction(reviewIdSchema, input, async ({ reviewId }) => {
    const { actor } = await requirePermission("DEALS_MODERATE");
    const r = await hideReview(actor, reviewId);
    refresh();
    return r;
  });
}

export async function keepReviewAction(input: unknown) {
  return runAction(reviewIdSchema, input, async ({ reviewId }) => {
    const { actor } = await requirePermission("DEALS_MODERATE");
    const r = await dismissReviewFlags(actor, reviewId);
    refresh();
    return r;
  });
}
