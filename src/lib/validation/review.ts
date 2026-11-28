import { z } from "zod";

/** Shared by the review form (client) and saveReviewAction (server). */
export const reviewSchema = z.object({
  dealId: z.string().min(1).max(40),
  rating: z.number().int().min(1, "Choose a rating from 1 to 5 stars.").max(5, "Choose a rating from 1 to 5 stars."),
  body: z
    .string()
    .trim()
    .max(1000, "Keep your review under 1,000 characters.")
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export const reviewReplySchema = z.object({
  reviewId: z.string().min(1).max(40),
  reply: z.string().trim().min(2, "Write a short reply.").max(1000, "Keep your reply under 1,000 characters."),
});

export const reviewIdSchema = z.object({ reviewId: z.string().min(1).max(40) });
