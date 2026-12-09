-- Events owns the optional link from a PLAY event to the confirmed Pitch booking that hosts it.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'EVENT_CANCELLED_PITCH_BOOKING';

ALTER TABLE "Event" ADD COLUMN "pitchBookingId" TEXT;

CREATE UNIQUE INDEX "Event_pitchBookingId_key" ON "Event"("pitchBookingId");

ALTER TABLE "Event" ADD CONSTRAINT "Event_pitchBookingId_fkey" FOREIGN KEY ("pitchBookingId") REFERENCES "PitchBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
