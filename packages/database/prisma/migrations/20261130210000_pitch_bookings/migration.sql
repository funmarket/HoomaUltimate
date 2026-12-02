CREATE TYPE "PitchBookingStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'COMPLETED');

CREATE TABLE "PitchBooking" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "bookedByUserId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "quotedPriceMinor" INTEGER NOT NULL,
    "quotedCurrency" VARCHAR(3) NOT NULL,
    "idempotencyKey" VARCHAR(36) NOT NULL,
    "status" "PitchBookingStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelReason" VARCHAR(100),
    "cancelledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PitchBooking_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PitchBooking_resourceId_status_startsAt_endsAt_idx"
    ON "PitchBooking"("resourceId", "status", "startsAt", "endsAt");
CREATE INDEX "PitchBooking_bookedByUserId_createdAt_id_idx"
    ON "PitchBooking"("bookedByUserId", "createdAt", "id");
CREATE UNIQUE INDEX "PitchBooking_user_idempotency_key"
    ON "PitchBooking"("bookedByUserId", "idempotencyKey");

ALTER TABLE "PitchBooking"
    ADD CONSTRAINT "PitchBooking_resourceId_fkey"
    FOREIGN KEY ("resourceId") REFERENCES "PitchResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PitchBooking"
    ADD CONSTRAINT "PitchBooking_bookedByUserId_fkey"
    FOREIGN KEY ("bookedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
