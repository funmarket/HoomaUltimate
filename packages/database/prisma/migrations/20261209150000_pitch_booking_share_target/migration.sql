-- Pitch-owned: a booker shares a live reservation with a Community, Team or Athletes group they belong to.
CREATE TYPE "PitchShareTargetType" AS ENUM ('COMMUNITY', 'TEAM', 'ATHLETES');

CREATE TABLE "PitchBookingShareTarget" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "targetType" "PitchShareTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PitchBookingShareTarget_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PitchBookingShareTarget_booking_target_key" ON "PitchBookingShareTarget"("bookingId", "targetType", "targetId");

CREATE INDEX "PitchBookingShareTarget_targetType_targetId_createdAt_idx" ON "PitchBookingShareTarget"("targetType", "targetId", "createdAt");

ALTER TABLE "PitchBookingShareTarget" ADD CONSTRAINT "PitchBookingShareTarget_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "PitchBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PitchBookingShareTarget" ADD CONSTRAINT "PitchBookingShareTarget_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
