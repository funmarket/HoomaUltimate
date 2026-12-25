-- "Plan a Trip With Me": a Ride Request that only one chosen driver sees. Additive: two new enum values
-- and one nullable column with no default, so existing rows are not rewritten and need no backfill.
ALTER TYPE "RideRequestAudienceScope" ADD VALUE IF NOT EXISTS 'DRIVER';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'RIDE_TRIP_REQUESTED';

ALTER TABLE "RideRequest" ADD COLUMN "invitedDriverUserId" TEXT;

-- An invited driver belongs to a DRIVER Request only. The other way round stays allowed, because deleting
-- the driver's account clears the column; that Request is then visible to its owner alone. The scope is
-- compared as text: a value added above cannot be used as the enum inside the same transaction.
ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_invited_driver_scope_check"
    CHECK ("invitedDriverUserId" IS NULL OR "audienceScope"::text = 'DRIVER') NOT VALID;
ALTER TABLE "RideRequest" VALIDATE CONSTRAINT "RideRequest_invited_driver_scope_check";

ALTER TABLE "RideRequest"
  ADD CONSTRAINT "RideRequest_invitedDriverUserId_fkey" FOREIGN KEY ("invitedDriverUserId")
    REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "RideRequest_invitedDriverUserId_idx" ON "RideRequest"("invitedDriverUserId");
