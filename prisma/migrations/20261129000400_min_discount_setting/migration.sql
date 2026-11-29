-- Data: the minimum discount a deal needs to be published (owner-editable in /admin/settings).
-- New databases also get it from `pnpm db:seed`; this covers existing ones without re-running the
-- seed (which would reset category names and order). Never overwrites an owner's value.
INSERT INTO "PlatformSetting" ("key", "value", "updatedAt")
VALUES ('deals.minDiscountPercent', '10'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
