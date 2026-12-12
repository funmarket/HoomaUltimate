-- Ride Pick Me Up pickup confirmation, mirroring the Share a Ride participation design (M1b).
-- Additive and backward compatible: two nullable columns on the selected-driver response, no backfill.
-- The Request owner (the passenger) and the responding driver each write only their own column, once, and
-- clear only their own while the selection is live (response ACCEPTED on a MATCHED Request), under the
-- Request lock. No status-scoped CHECK, so cancelling or completing the Request keeps working.
ALTER TABLE "RideRequestDriverResponse"
  ADD COLUMN "driverConfirmedPickupAt" TIMESTAMP(3),
  ADD COLUMN "passengerConfirmedPickupAt" TIMESTAMP(3);
