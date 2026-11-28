import { describe, expect, it } from "vitest";
import { averageRating, reviewCountLabel } from "@/lib/reviews";
import { reviewReplySchema, reviewSchema } from "@/lib/validation/review";

describe("averageRating", () => {
  it("rounds to one decimal and is null without reviews", () => {
    expect(averageRating(0, 0)).toBeNull();
    expect(averageRating(13, 3)).toBe(4.3);
    expect(averageRating(10, 2)).toBe(5);
  });
  it("labels counts", () => {
    expect(reviewCountLabel(1)).toBe("1 review");
    expect(reviewCountLabel(1200)).toBe("1,200 reviews");
  });
});

describe("reviewSchema", () => {
  it("accepts 1–5 whole stars with optional trimmed text", () => {
    expect(reviewSchema.parse({ dealId: "d1", rating: 5, body: "  Great  " })).toEqual({
      dealId: "d1",
      rating: 5,
      body: "Great",
    });
    expect(reviewSchema.parse({ dealId: "d1", rating: 3, body: "   " }).body).toBeUndefined();
  });
  it("rejects missing, fractional and out-of-range ratings, and overlong text", () => {
    for (const rating of [0, 6, 4.5]) expect(reviewSchema.safeParse({ dealId: "d1", rating }).success).toBe(false);
    expect(reviewSchema.safeParse({ dealId: "d1", rating: 4, body: "x".repeat(1001) }).success).toBe(false);
  });
  it("requires a non-empty reply", () => {
    expect(reviewReplySchema.safeParse({ reviewId: "r1", reply: " " }).success).toBe(false);
    expect(reviewReplySchema.safeParse({ reviewId: "r1", reply: "Thanks!" }).success).toBe(true);
  });
});
