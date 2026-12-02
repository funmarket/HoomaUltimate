ALTER TABLE "RideOffer"
  ADD COLUMN "customDestinationLatitude" DECIMAL(10,7),
  ADD COLUMN "customDestinationLongitude" DECIMAL(10,7),
  ADD CONSTRAINT "RideOffer_custom_destination_coordinates_check" CHECK (
    ("customDestinationLatitude" IS NULL AND "customDestinationLongitude" IS NULL)
    OR ("customDestinationLabel" IS NOT NULL AND "customDestinationLatitude" IS NOT NULL
      AND "customDestinationLongitude" IS NOT NULL AND "customDestinationLatitude" BETWEEN -90 AND 90
      AND "customDestinationLongitude" BETWEEN -180 AND 180)
  );

ALTER TABLE "RideRequest"
  ADD COLUMN "customDestinationLatitude" DECIMAL(10,7),
  ADD COLUMN "customDestinationLongitude" DECIMAL(10,7),
  ADD CONSTRAINT "RideRequest_custom_destination_coordinates_check" CHECK (
    ("customDestinationLatitude" IS NULL AND "customDestinationLongitude" IS NULL)
    OR ("customDestinationLabel" IS NOT NULL AND "customDestinationLatitude" IS NOT NULL
      AND "customDestinationLongitude" IS NOT NULL AND "customDestinationLatitude" BETWEEN -90 AND 90
      AND "customDestinationLongitude" BETWEEN -180 AND 180)
  );
