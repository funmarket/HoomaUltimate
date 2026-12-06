-- Ride request endpoint policy: the three endpoint restrictions matchDayLeg cannot express.
-- Additive and nullable only. Historical and ordinary requests keep NULL; nothing is inferred or backfilled.
-- matchDayLeg stays the sole owner of Match Day direction.

-- CreateEnum
CREATE TYPE "RideEndpointPolicy" AS ENUM ('HOOMA_PLACE_DESTINATION', 'HOOMA_PLACE_PICKUP', 'CURRENT_LOCATION_PICKUP');

-- AlterTable
ALTER TABLE "RideRequest" ADD COLUMN "endpointPolicy" "RideEndpointPolicy";

-- Integrity: a policy never coexists with a Match Day leg.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_endpoint_policy_leg_exclusive_check"
  CHECK ("endpointPolicy" IS NULL OR "matchDayLeg" IS NULL);

-- Integrity: a policy belongs to ordinary GENERAL requests only.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_endpoint_policy_context_check"
  CHECK ("endpointPolicy" IS NULL OR "context" = 'GENERAL');

-- Integrity: HOOMA Places destination is a canonical Place or published Event reference, never a custom address.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_hooma_place_destination_check"
  CHECK ("endpointPolicy" <> 'HOOMA_PLACE_DESTINATION' OR "destinationPlaceId" IS NOT NULL OR "eventId" IS NOT NULL);

-- Integrity: HOOMA Places pickup is a canonical Place or Event reference with its resolved map point.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_hooma_place_pickup_check"
  CHECK ("endpointPolicy" <> 'HOOMA_PLACE_PICKUP' OR (("pickupPlaceId" IS NOT NULL OR "pickupEventId" IS NOT NULL) AND "pickupLatitude" IS NOT NULL));

-- Integrity: a current-location pickup is a private device point, never a canonical reference.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_current_location_pickup_check"
  CHECK ("endpointPolicy" <> 'CURRENT_LOCATION_PICKUP' OR ("pickupPlaceId" IS NULL AND "pickupEventId" IS NULL AND "pickupLatitude" IS NOT NULL AND "pickupLongitude" IS NOT NULL));
