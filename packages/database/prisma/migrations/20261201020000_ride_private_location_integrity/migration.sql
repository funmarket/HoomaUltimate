ALTER TABLE "RideOffer"
  ADD COLUMN "originLocationLabel" TEXT,
  ADD COLUMN "originLatitude" DECIMAL(10,7),
  ADD COLUMN "originLongitude" DECIMAL(10,7);

ALTER TABLE "RideRequest"
  ADD COLUMN "pickupLocationLabel" TEXT,
  ADD COLUMN "pickupLatitude" DECIMAL(10,7),
  ADD COLUMN "pickupLongitude" DECIMAL(10,7);

ALTER TABLE "RideMeetingPoint"
  ADD CONSTRAINT "RideMeetingPoint_coordinates_pair_check"
  CHECK (("latitude" IS NULL) = ("longitude" IS NULL)) NOT VALID;

ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_origin_coordinates_pair_check"
  CHECK (("originLatitude" IS NULL) = ("originLongitude" IS NULL)) NOT VALID,
  ADD CONSTRAINT "RideOffer_origin_coordinates_range_check"
  CHECK ("originLatitude" IS NULL OR ("originLatitude" BETWEEN -90 AND 90 AND "originLongitude" BETWEEN -180 AND 180 AND "originLocationLabel" IS NOT NULL AND btrim("originLocationLabel") <> '')) NOT VALID;

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_pickup_coordinates_pair_check"
  CHECK (("pickupLatitude" IS NULL) = ("pickupLongitude" IS NULL)) NOT VALID,
  ADD CONSTRAINT "RideRequest_pickup_coordinates_range_check"
  CHECK ("pickupLatitude" IS NULL OR ("pickupLatitude" BETWEEN -90 AND 90 AND "pickupLongitude" BETWEEN -180 AND 180 AND "pickupLocationLabel" IS NOT NULL AND btrim("pickupLocationLabel") <> '')) NOT VALID;

ALTER TABLE "RideMeetingPoint"
  ADD CONSTRAINT "RideMeetingPoint_coordinates_range_check"
  CHECK ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180 AND btrim("label") <> '')) NOT VALID;
