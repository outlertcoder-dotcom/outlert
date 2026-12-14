-- Hand-written: Prisma ignores CHECK constraints, so this causes no drift.
-- Owner rule (2026-12-14): every deal has an end date; deals end at 11:59 PM Eastern Time on that date.

-- 1. Deals that are live, paused, in review or removed (restorable) but have no end date get a visible one:
--    11:59 PM Eastern, 30 days after today or after their scheduled start, whichever is later.
--    They are never left as "runs forever"; sellers see and can change the date in their dashboard.
UPDATE "Deal"
SET "expiresAt" = (
  (
    (GREATEST((now() AT TIME ZONE 'America/New_York')::date,
              COALESCE(("startsAt" AT TIME ZONE 'America/New_York')::date, (now() AT TIME ZONE 'America/New_York')::date)) + 30)::timestamp
    + time '23:59'
  ) AT TIME ZONE 'America/New_York'
)
-- Deleted deals are included: they keep their old status, and the check below covers every row.
WHERE "expiresAt" IS NULL
  AND "status" IN ('PUBLISHED', 'PAUSED', 'PENDING_REVIEW', 'REMOVED');

-- 2. From now on the database refuses a live, paused or in-review deal without an end date.
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_live_needs_end_date_check"
  CHECK ("status" NOT IN ('PUBLISHED', 'PAUSED', 'PENDING_REVIEW') OR "expiresAt" IS NOT NULL);
