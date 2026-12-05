-- Match Day journey direction and canonical pickup/origin references.
-- Additive and nullable only: existing rides keep every new column NULL and
-- their ordinary GENERAL and MATCHDAY behaviour, so nothing is backfilled.

-- CreateEnum
CREATE TYPE "RideMatchDayLeg" AS ENUM ('TO_GAME', 'OFF_GAME');

-- AlterTable
ALTER TABLE "RideOffer"
  ADD COLUMN "matchDayLeg" "RideMatchDayLeg",
  ADD COLUMN "originPlaceId" TEXT,
  ADD COLUMN "originEventId" TEXT;

-- AlterTable
ALTER TABLE "RideRequest"
  ADD COLUMN "matchDayLeg" "RideMatchDayLeg",
  ADD COLUMN "pickupPlaceId" TEXT,
  ADD COLUMN "pickupEventId" TEXT;

-- CreateIndex
CREATE INDEX "RideOffer_originPlaceId_idx" ON "RideOffer"("originPlaceId");

-- CreateIndex
CREATE INDEX "RideOffer_originEventId_idx" ON "RideOffer"("originEventId");

-- CreateIndex
CREATE INDEX "RideRequest_pickupPlaceId_idx" ON "RideRequest"("pickupPlaceId");

-- CreateIndex
CREATE INDEX "RideRequest_pickupEventId_idx" ON "RideRequest"("pickupEventId");

-- AddForeignKey
ALTER TABLE "RideOffer" ADD CONSTRAINT "RideOffer_originPlaceId_fkey" FOREIGN KEY ("originPlaceId") REFERENCES "Place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideOffer" ADD CONSTRAINT "RideOffer_originEventId_fkey" FOREIGN KEY ("originEventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideRequest" ADD CONSTRAINT "RideRequest_pickupPlaceId_fkey" FOREIGN KEY ("pickupPlaceId") REFERENCES "Place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideRequest" ADD CONSTRAINT "RideRequest_pickupEventId_fkey" FOREIGN KEY ("pickupEventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity: a journey leg exists only on MATCHDAY rides.
ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_match_day_leg_context_check"
  CHECK ("matchDayLeg" IS NULL OR "context" = 'MATCHDAY');

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_match_day_leg_context_check"
  CHECK ("matchDayLeg" IS NULL OR "context" = 'MATCHDAY');

-- Integrity: at most one canonical reference per pickup or origin.
ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_origin_single_reference_check"
  CHECK (num_nonnulls("originPlaceId", "originEventId") <= 1);

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_pickup_single_reference_check"
  CHECK (num_nonnulls("pickupPlaceId", "pickupEventId") <= 1);

-- Integrity: a canonical reference always carries the resolved private coordinates.
ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_origin_reference_coordinates_check"
  CHECK (("originPlaceId" IS NULL AND "originEventId" IS NULL) OR "originLatitude" IS NOT NULL);

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_pickup_reference_coordinates_check"
  CHECK (("pickupPlaceId" IS NULL AND "pickupEventId" IS NULL) OR "pickupLatitude" IS NOT NULL);
