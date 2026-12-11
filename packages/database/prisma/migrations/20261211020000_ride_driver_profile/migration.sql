CREATE TABLE "RideDriverProfile" (
    "userId" TEXT NOT NULL,
    "vehicleMake" VARCHAR(80) NOT NULL,
    "vehicleModel" VARCHAR(80) NOT NULL,
    "vehicleYear" INTEGER,
    "vehicleColor" VARCHAR(40),
    "photoMediaId" TEXT,
    "photoObjectKey" TEXT,
    "photoContentType" TEXT,
    "photoSizeBytes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RideDriverProfile_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "RideDriverProfile_vehicleMake_check"
      CHECK (length(btrim("vehicleMake")) BETWEEN 1 AND 80),
    CONSTRAINT "RideDriverProfile_vehicleModel_check"
      CHECK (length(btrim("vehicleModel")) BETWEEN 1 AND 80),
    CONSTRAINT "RideDriverProfile_vehicleColor_check"
      CHECK ("vehicleColor" IS NULL OR length(btrim("vehicleColor")) BETWEEN 1 AND 40),
    CONSTRAINT "RideDriverProfile_vehicleYear_check"
      CHECK ("vehicleYear" IS NULL OR "vehicleYear" BETWEEN 1886 AND 2200),
    CONSTRAINT "RideDriverProfile_photo_metadata_check"
      CHECK (
        ("photoMediaId" IS NULL AND "photoObjectKey" IS NULL AND "photoContentType" IS NULL AND "photoSizeBytes" IS NULL)
        OR
        (
          "photoMediaId" IS NOT NULL
          AND "photoMediaId" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          AND "photoObjectKey" IS NOT NULL
          AND "photoContentType" IS NOT NULL
          AND "photoContentType" = 'image/webp'
          AND "photoSizeBytes" IS NOT NULL
          AND "photoSizeBytes" > 0
          AND split_part("photoObjectKey", '/', 1) IN ('production', 'staging', 'development')
          AND split_part("photoObjectKey", '/', 2) = 'media'
          AND split_part("photoObjectKey", '/', 3) = 'v1'
          AND split_part("photoObjectKey", '/', 4) = 'ride-vehicle'
          AND split_part("photoObjectKey", '/', 5) = "userId"
          AND split_part("photoObjectKey", '/', 6) = "photoMediaId"
          AND split_part("photoObjectKey", '/', 7) = 'master.webp'
          AND array_length(string_to_array("photoObjectKey", '/'), 1) = 7
        )
      )
);

CREATE UNIQUE INDEX "RideDriverProfile_photoMediaId_key" ON "RideDriverProfile"("photoMediaId");
CREATE UNIQUE INDEX "RideDriverProfile_photoObjectKey_key" ON "RideDriverProfile"("photoObjectKey");

ALTER TABLE "RideDriverProfile"
ADD CONSTRAINT "RideDriverProfile_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RideOffer" ADD COLUMN "vehicleYear" INTEGER;
ALTER TABLE "RideOffer"
ADD CONSTRAINT "RideOffer_vehicleYear_check"
CHECK ("vehicleYear" IS NULL OR "vehicleYear" BETWEEN 1886 AND 2200);

ALTER TABLE "UserPresentation"
ADD COLUMN "showDriverStatusOnPublicProfile" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "showDriverVehicleOnPublicProfile" BOOLEAN NOT NULL DEFAULT false;
