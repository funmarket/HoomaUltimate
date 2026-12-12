-- Append-only history of superseded seat attempts (written when a CANCELLED seat is reopened). Additive; no backfill:
-- attempts that were overwritten before this migration were never recorded and are not reconstructed.
CREATE TABLE "RideParticipationAttempt" (
    "id" TEXT NOT NULL,
    "participationId" TEXT NOT NULL,
    "passengerUserId" TEXT NOT NULL,
    "seatCount" INTEGER NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" "RideParticipationCancelReason",
    "driverConfirmedPickupAt" TIMESTAMP(3),
    "passengerConfirmedPickupAt" TIMESTAMP(3),
    "supersededAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RideParticipationAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RideParticipationAttempt_participationId_requestedAt_idx" ON "RideParticipationAttempt"("participationId", "requestedAt");
CREATE INDEX "RideParticipationAttempt_passengerUserId_requestedAt_idx" ON "RideParticipationAttempt"("passengerUserId", "requestedAt");

ALTER TABLE "RideParticipationAttempt" ADD CONSTRAINT "RideParticipationAttempt_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "RideParticipation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
