-- Ride M2: durable completion and cancellation facts.
-- Additive and backward compatible: no backfill. Offers completed and participations cancelled before this
-- migration keep NULL, meaning "not recorded"; nothing is inferred from timestamps or pickup columns.
CREATE TYPE "RideParticipationCancelReason" AS ENUM ('PASSENGER', 'DRIVER', 'RIDE_ENDED', 'EXPIRED');

ALTER TABLE "RideOffer"
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "endedEarlyAt" TIMESTAMP(3);

ALTER TABLE "RideParticipation"
  ADD COLUMN "cancelReason" "RideParticipationCancelReason";

-- COMPLETED has no outgoing transitions, so these cannot conflict with a later lifecycle change.
ALTER TABLE "RideOffer"
  ADD CONSTRAINT "RideOffer_completedAt_status_check"
    CHECK ("completedAt" IS NULL OR "status" = 'COMPLETED'),
  ADD CONSTRAINT "RideOffer_endedEarlyAt_check"
    CHECK ("endedEarlyAt" IS NULL OR ("status" = 'COMPLETED' AND "completedAt" IS NOT NULL));

-- A rebooked seat leaves CANCELLED, so the application clears the reason in the same write that clears
-- cancelledAt.
ALTER TABLE "RideParticipation"
  ADD CONSTRAINT "RideParticipation_cancelReason_status_check"
    CHECK ("cancelReason" IS NULL OR "status" = 'CANCELLED');
