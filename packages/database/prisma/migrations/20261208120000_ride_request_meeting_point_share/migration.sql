-- CF-7: the Request owner's explicit consent to show the saved private pickup to the selected driver.
-- Additive and nullable: existing rows stay "not shared". No backfill.
ALTER TABLE "RideRequestDriverResponse" ADD COLUMN "meetingPointSharedAt" TIMESTAMP(3);
