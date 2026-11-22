-- =============================================================================
-- Hand-written migration: integrity rules Prisma's schema language cannot express.
-- Prisma does not introspect CHECK constraints, triggers or functions, so none of
-- these cause schema drift. Keep this file in sync with docs/DATABASE_SCHEMA.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Full-text search: make Deal.searchVector a generated column.
--    Weighted: title (A) > item name (B) > description (C).
--    The GIN index "Deal_searchVector_idx" is declared in schema.prisma and is
--    dropped automatically with the column, so it is recreated below.
-- -----------------------------------------------------------------------------
ALTER TABLE "Deal" DROP COLUMN "searchVector";
ALTER TABLE "Deal" ADD COLUMN "searchVector" TSVECTOR GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('english', coalesce("itemName", '')), 'B') ||
  setweight(to_tsvector('english', coalesce("description", '')), 'C')
) STORED;
CREATE INDEX "Deal_searchVector_idx" ON "Deal" USING GIN ("searchVector");

-- -----------------------------------------------------------------------------
-- 2. Pricing integrity
-- -----------------------------------------------------------------------------
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_prices_non_negative_check"
  CHECK (("originalPrice" IS NULL OR "originalPrice" >= 0)
     AND ("dealPrice" IS NULL OR "dealPrice" >= 0));

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_price_not_above_original_check"
  CHECK ("originalPrice" IS NULL OR "dealPrice" IS NULL OR "dealPrice" <= "originalPrice");

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_price_drop_requires_prices_check"
  CHECK ("offerKind" <> 'PRICE_DROP' OR ("originalPrice" IS NOT NULL AND "dealPrice" IS NOT NULL));

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_discount_range_check"
  CHECK ("discountPercent" IS NULL OR ("discountPercent" >= 0 AND "discountPercent" <= 100));

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_currency_format_check"
  CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_dates_order_check"
  CHECK ("startsAt" IS NULL OR "expiresAt" IS NULL OR "expiresAt" > "startsAt");

ALTER TABLE "Deal" ADD CONSTRAINT "Deal_short_id_format_check"
  CHECK ("shortId" ~ '^[a-z0-9]{6,12}$');

-- -----------------------------------------------------------------------------
-- 3. Channel handles: stored lowercase, URL-safe, 3-30 chars.
--    Combined with the unique index this makes handles case-insensitively unique.
-- -----------------------------------------------------------------------------
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_handle_format_check"
  CHECK ("handle" = lower("handle") AND "handle" ~ '^[a-z0-9][a-z0-9_]{2,29}$');

ALTER TABLE "Channel" ADD CONSTRAINT "Channel_counters_non_negative_check"
  CHECK ("followerCount" >= 0 AND "activeDealCount" >= 0);

-- -----------------------------------------------------------------------------
-- 4. Country codes
-- -----------------------------------------------------------------------------
ALTER TABLE "Address" ADD CONSTRAINT "Address_country_format_check"
  CHECK ("countryCode" ~ '^[A-Z]{2}$');
ALTER TABLE "User" ADD CONSTRAINT "User_country_format_check"
  CHECK ("countryCode" ~ '^[A-Z]{2}$');

-- -----------------------------------------------------------------------------
-- 5. Reports target exactly one thing; one open report per user per deal.
-- -----------------------------------------------------------------------------
ALTER TABLE "Report" ADD CONSTRAINT "Report_one_target_check"
  CHECK (num_nonnulls("dealId", "channelId") = 1);

-- Enforced by trigger rather than a partial unique index so the schema stays
-- free of preview features (partial indexes are a Prisma preview in 7.x).
CREATE OR REPLACE FUNCTION report_prevent_duplicate_open() RETURNS trigger AS $$
BEGIN
  IF NEW."reporterId" IS NOT NULL AND NEW."status" IN ('OPEN', 'IN_REVIEW') AND EXISTS (
    SELECT 1 FROM "Report" r
    WHERE r."reporterId" = NEW."reporterId"
      AND r."id" <> NEW."id"
      AND r."status" IN ('OPEN', 'IN_REVIEW')
      AND r."dealId" IS NOT DISTINCT FROM NEW."dealId"
      AND r."channelId" IS NOT DISTINCT FROM NEW."channelId"
  ) THEN
    RAISE EXCEPTION 'duplicate open report' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Report_prevent_duplicate_open"
  BEFORE INSERT OR UPDATE OF "status", "reporterId", "dealId", "channelId" ON "Report"
  FOR EACH ROW EXECUTE FUNCTION report_prevent_duplicate_open();

-- -----------------------------------------------------------------------------
-- 6. Last-owner protection (defense in depth; the service layer checks first).
--    Blocks any UPDATE or DELETE that would leave zero ACTIVE owners.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION user_protect_last_owner() RETURNS trigger AS $$
DECLARE
  remaining integer;
BEGIN
  IF OLD."platformRole" = 'OWNER' AND OLD."status" = 'ACTIVE' AND OLD."deletedAt" IS NULL THEN
    IF TG_OP = 'DELETE'
       OR NEW."platformRole" <> 'OWNER'
       OR NEW."status" <> 'ACTIVE'
       OR NEW."deletedAt" IS NOT NULL THEN
      -- Serialize concurrent owner changes.
      PERFORM pg_advisory_xact_lock(hashtext('user_protect_last_owner'));
      SELECT count(*) INTO remaining FROM "User"
        WHERE "platformRole" = 'OWNER' AND "status" = 'ACTIVE' AND "deletedAt" IS NULL
          AND "id" <> OLD."id";
      IF remaining = 0 THEN
        RAISE EXCEPTION 'cannot remove, demote or deactivate the last active owner'
          USING ERRCODE = 'P0001', HINT = 'LAST_OWNER';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_protect_last_owner"
  BEFORE UPDATE OF "platformRole", "status", "deletedAt" OR DELETE ON "User"
  FOR EACH ROW EXECUTE FUNCTION user_protect_last_owner();

-- -----------------------------------------------------------------------------
-- 7. Append-only audit log.
--    The only permitted UPDATE is the FK cascade that nulls "actorId" when a
--    user is erased (privacy). Everything else is rejected, as are deletes.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."actorId" IS NULL
     AND OLD."actorId" IS NOT NULL
     AND (to_jsonb(NEW) - 'actorId') = (to_jsonb(OLD) - 'actorId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'AuditLog is append-only' USING ERRCODE = 'P0001', HINT = 'AUDIT_APPEND_ONLY';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- -----------------------------------------------------------------------------
-- 8. Category tree is at most two levels deep (category -> subcategory).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION category_max_depth() RETURNS trigger AS $$
BEGIN
  IF NEW."parentId" IS NOT NULL THEN
    IF NEW."parentId" = NEW."id" THEN
      RAISE EXCEPTION 'category cannot be its own parent' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM "Category" WHERE "id" = NEW."parentId" AND "parentId" IS NOT NULL) THEN
      RAISE EXCEPTION 'categories may only be two levels deep' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM "Category" WHERE "parentId" = NEW."id") THEN
      RAISE EXCEPTION 'a category with subcategories cannot become a subcategory' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Category_max_depth"
  BEFORE INSERT OR UPDATE OF "parentId" ON "Category"
  FOR EACH ROW EXECUTE FUNCTION category_max_depth();

-- -----------------------------------------------------------------------------
-- 9. Misc value checks
-- -----------------------------------------------------------------------------
ALTER TABLE "DealImage" ADD CONSTRAINT "DealImage_sort_order_range_check"
  CHECK ("sortOrder" >= 0 AND "sortOrder" < 10);

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_bytes_positive_check"
  CHECK ("bytes" IS NULL OR "bytes" > 0);
