-- One publish attempt creates one Ride. Additive and nullable: existing rows and older API versions,
-- which never write these columns, keep working, and NULL keys never conflict.
ALTER TABLE "RideOffer"
  ADD COLUMN "creationKey" VARCHAR(36),
  ADD COLUMN "creationFingerprint" CHAR(64);
CREATE UNIQUE INDEX "RideOffer_driverUserId_creationKey_key"
ON "RideOffer"("driverUserId", "creationKey");

ALTER TABLE "RideRequest"
  ADD COLUMN "creationKey" VARCHAR(36),
  ADD COLUMN "creationFingerprint" CHAR(64);
CREATE UNIQUE INDEX "RideRequest_requesterUserId_creationKey_key"
ON "RideRequest"("requesterUserId", "creationKey");
