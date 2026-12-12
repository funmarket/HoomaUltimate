-- Ride M1b: pickup confirmation on a Share a Ride participation.
-- Additive and backward compatible: two nullable columns, no backfill. Existing participations, including
-- completed ones, keep NULL because boarding was never recorded and is not guessed.
-- Each party writes only its own column, once, and may clear only its own while the participation is live.
-- Deliberately no status-scoped CHECK: cancelling a seat or an Offer after pickup must keep working and
-- keeps the recorded fact. The live-state rule is enforced by the application under the Offer lock.
ALTER TABLE "RideParticipation"
  ADD COLUMN "driverConfirmedPickupAt" TIMESTAMP(3),
  ADD COLUMN "passengerConfirmedPickupAt" TIMESTAMP(3);
