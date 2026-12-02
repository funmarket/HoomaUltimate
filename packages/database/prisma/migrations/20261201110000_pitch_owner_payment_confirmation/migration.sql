ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_BOOKING_PAYMENT_CONFIRMED';

ALTER TABLE "UserNotification"
  ADD COLUMN "dedupeKey" TEXT;

CREATE UNIQUE INDEX "UserNotification_dedupeKey_key"
  ON "UserNotification"("dedupeKey");
