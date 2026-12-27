-- A driver may add Driver Card photos before typing the car, so make and model may both be empty
-- until then. It only loosens the old rule: every existing row already satisfies the new one.
ALTER TABLE "RideDriverProfile"
  DROP CONSTRAINT "RideDriverProfile_vehicleMake_check",
  DROP CONSTRAINT "RideDriverProfile_vehicleModel_check",
  ADD CONSTRAINT "RideDriverProfile_vehicleMake_check"
    CHECK (length(btrim("vehicleMake")) BETWEEN 1 AND 80 OR ("vehicleMake" = '' AND "vehicleModel" = '')),
  ADD CONSTRAINT "RideDriverProfile_vehicleModel_check"
    CHECK (length(btrim("vehicleModel")) BETWEEN 1 AND 80 OR ("vehicleMake" = '' AND "vehicleModel" = ''));
