-- Additive: the driver's typed contact number. Existing profiles keep NULL until the driver enters one.
ALTER TABLE "RideDriverProfile" ADD COLUMN "contactPhone" VARCHAR(16);
