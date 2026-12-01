ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_SLOT_AVAILABLE';
ALTER TYPE "UserNotificationContextType" ADD VALUE 'PITCH_AVAILABILITY';

CREATE TABLE "PitchAvailabilityWatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PitchAvailabilityWatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PitchAvailabilityWatch_valid_interval" CHECK ("endsAt" > "startsAt")
);

CREATE UNIQUE INDEX "PitchAvailabilityWatch_idempotency"
ON "PitchAvailabilityWatch"("userId", "resourceId", "startsAt", "endsAt");
CREATE INDEX "PitchAvailabilityWatch_resource_state_expiry_start_idx"
ON "PitchAvailabilityWatch"("resourceId", "cancelledAt", "notifiedAt", "expiresAt", "startsAt");
CREATE INDEX "PitchAvailabilityWatch_expiry_state_idx"
ON "PitchAvailabilityWatch"("expiresAt", "expiredAt", "cancelledAt", "notifiedAt");
CREATE INDEX "PitchAvailabilityWatch_user_state_expiry_created_idx"
ON "PitchAvailabilityWatch"("userId", "cancelledAt", "expiresAt", "createdAt");

ALTER TABLE "PitchAvailabilityWatch"
ADD CONSTRAINT "PitchAvailabilityWatch_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PitchAvailabilityWatch"
ADD CONSTRAINT "PitchAvailabilityWatch_resourceId_fkey"
FOREIGN KEY ("resourceId") REFERENCES "PitchResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
