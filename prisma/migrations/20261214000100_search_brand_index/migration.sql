-- Search matches brand / item names with pg_trgm (typos, partial words).
CREATE INDEX "Deal_itemName_idx" ON "Deal" USING GIN ("itemName" gin_trgm_ops);
