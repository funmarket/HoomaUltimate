-- Events owns the optional link from a PLAY event to the confirmed Pitch booking that hosts it.
-- A plain unique column, validated through the Events-owned EventPitchBookingReader port: no database
-- foreign key couples Events persistence to Pitch tables.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'EVENT_CANCELLED_PITCH_BOOKING';

ALTER TABLE "Event" ADD COLUMN "pitchBookingId" TEXT;

CREATE UNIQUE INDEX "Event_pitchBookingId_key" ON "Event"("pitchBookingId");
