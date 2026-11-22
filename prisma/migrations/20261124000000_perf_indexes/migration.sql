-- Phase 10: index for per-member activity lookups (inferred interests job).
CREATE INDEX "AnalyticsEvent_userId_createdAt_idx" ON "AnalyticsEvent"("userId", "createdAt");
