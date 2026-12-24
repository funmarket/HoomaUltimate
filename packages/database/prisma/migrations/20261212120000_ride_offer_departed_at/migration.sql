-- Ride M1a: record the actual first departure of a Ride Offer.
-- Additive and backward compatible: one nullable column, no backfill. Offers that already departed or
-- completed keep NULL because their true departure instant was never recorded and is not guessed.
-- The application writes the value once, inside the locked OPEN/FULL -> DEPARTED transition.
ALTER TABLE "RideOffer" ADD COLUMN "departedAt" TIMESTAMP(3);

-- A departure instant can only exist on an Offer that is (or was) departed. DEPARTED only leads to
-- COMPLETED, so no other status can carry one.
ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_departedAt_status_check"
  CHECK ("departedAt" IS NULL OR "status" IN ('DEPARTED', 'COMPLETED'));
