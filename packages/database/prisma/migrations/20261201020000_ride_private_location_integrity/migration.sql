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
  CHECK (("latitude" IS NULL) = ("longitude" IS NULL));

ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_origin_coordinates_pair_check"
  CHECK (("originLatitude" IS NULL) = ("originLongitude" IS NULL));

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_pickup_coordinates_pair_check"
  CHECK (("pickupLatitude" IS NULL) = ("pickupLongitude" IS NULL));
