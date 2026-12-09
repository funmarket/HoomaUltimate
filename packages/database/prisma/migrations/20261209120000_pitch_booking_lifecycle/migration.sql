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
