-- Hand-written: Prisma ignores CHECK constraints, so these cause no drift.
ALTER TABLE "DealReview" ADD CONSTRAINT "DealReview_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "DealReview" ADD CONSTRAINT "DealReview_flagCount_check" CHECK ("flagCount" >= 0);
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_review_totals_check" CHECK ("reviewCount" >= 0 AND "ratingSum" >= 0);
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_likeCount_check" CHECK ("likeCount" >= 0);
