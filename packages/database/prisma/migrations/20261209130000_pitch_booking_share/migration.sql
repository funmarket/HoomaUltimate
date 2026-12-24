-- Pitch reservation share links (ADR-081). Additive: one new Pitch-owned table; only the token
-- hash is stored.
CREATE TABLE "PitchBookingShare" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "PitchBookingShare_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PitchBookingShare_tokenHash_key" ON "PitchBookingShare"("tokenHash");
CREATE INDEX "PitchBookingShare_bookingId_revokedAt_idx" ON "PitchBookingShare"("bookingId", "revokedAt");

ALTER TABLE "PitchBookingShare" ADD CONSTRAINT "PitchBookingShare_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "PitchBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PitchBookingShare" ADD CONSTRAINT "PitchBookingShare_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
