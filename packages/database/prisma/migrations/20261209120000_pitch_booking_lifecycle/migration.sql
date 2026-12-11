-- Pitch reservation lifecycle (owner-confirmed, customer callback phone, no-show).
-- Additive and nullable: no enum change. Pending = ACTIVE with confirmedAt IS NULL.
ALTER TABLE "PitchBooking"
  ADD COLUMN "callbackPhone" VARCHAR(20),
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "confirmedByUserId" TEXT,
  ADD COLUMN "cancelledByUserId" TEXT,
  ADD COLUMN "noShowAt" TIMESTAMP(3);

-- Reservations made before this lifecycle were instant: treat them as already confirmed.
UPDATE "PitchBooking" SET "confirmedAt" = "createdAt" WHERE "status" IN ('ACTIVE', 'COMPLETED');

CREATE INDEX "PitchBooking_status_confirmedAt_endsAt_idx" ON "PitchBooking"("status", "confirmedAt", "endsAt");

ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_BOOKING_CONFIRMED';
ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_BOOKING_NO_SHOW';

-- Pitch-owned no-show warning (separate from platform moderation yellow/red cards).
CREATE TABLE "PitchNoShowWarning" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "issuedByUserId" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "PitchNoShowWarning_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PitchNoShowWarning_bookingId_key" ON "PitchNoShowWarning"("bookingId");
CREATE INDEX "PitchNoShowWarning_userId_expiresAt_idx" ON "PitchNoShowWarning"("userId", "expiresAt");
ALTER TABLE "PitchNoShowWarning" ADD CONSTRAINT "PitchNoShowWarning_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PitchNoShowWarning" ADD CONSTRAINT "PitchNoShowWarning_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "PitchBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
