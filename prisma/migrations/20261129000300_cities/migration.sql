-- Cities from GeoNames (cities5000, CC BY 4.0), loaded by `pnpm geo:import-cities`.
-- Addresses and member profiles reference the chosen city; the text columns stay for display.
CREATE TABLE "City" (
    "id" INTEGER NOT NULL,
    "countryCode" CHAR(2) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "asciiName" VARCHAR(200) NOT NULL,
    "altNames" TEXT,
    "admin1Code" VARCHAR(20),
    "admin1Name" VARCHAR(200),
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "population" INTEGER NOT NULL DEFAULT 0,
    "timezone" VARCHAR(40) NOT NULL,

    CONSTRAINT "City_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "City_countryCode_population_idx" ON "City"("countryCode", "population" DESC);
CREATE INDEX "City_latitude_longitude_idx" ON "City"("latitude", "longitude");
-- pg_trgm is enabled by 20261118000100_constraints_and_search.
CREATE INDEX "City_asciiName_idx" ON "City" USING GIN ("asciiName" gin_trgm_ops);
CREATE INDEX "City_name_idx" ON "City" USING GIN ("name" gin_trgm_ops);

ALTER TABLE "Address" ADD COLUMN "cityId" INTEGER;
ALTER TABLE "User" ADD COLUMN "cityId" INTEGER;
CREATE INDEX "Address_cityId_idx" ON "Address"("cityId");
CREATE INDEX "User_cityId_idx" ON "User"("cityId");

ALTER TABLE "Address" ADD CONSTRAINT "Address_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;
