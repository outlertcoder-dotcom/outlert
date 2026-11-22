-- Phase 4: postal code centroids for location-based discovery.

-- CreateTable
CREATE TABLE "PostalCode" (
    "countryCode" CHAR(2) NOT NULL,
    "postalCode" TEXT NOT NULL,
    "placeName" TEXT NOT NULL,
    "adminCode1" TEXT,
    "adminName1" TEXT,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,

    CONSTRAINT "PostalCode_pkey" PRIMARY KEY ("countryCode","postalCode")
);

-- CreateIndex
CREATE INDEX "PostalCode_countryCode_adminCode1_placeName_idx" ON "PostalCode"("countryCode", "adminCode1", "placeName");

-- CreateIndex
CREATE INDEX "PostalCode_placeName_idx" ON "PostalCode"("placeName");

-- CreateIndex
CREATE INDEX "PostalCode_latitude_longitude_idx" ON "PostalCode"("latitude", "longitude");
