CREATE TYPE "UserNotificationContextType" AS ENUM (
  'COMMUNITY',
  'EVENT',
  'ATHLETES',
  'TEAM',
  'RIDE',
  'ULTRAS',
  'GAMER_SQUAD',
  'GAMER_DIRECT',
  'USER_DIRECT',
  'PITCH_BOOKING'
);

ALTER TABLE "UserNotification"
  ALTER COLUMN "contextType" TYPE "UserNotificationContextType"
  USING "contextType"::text::"UserNotificationContextType";

ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_BOOKING_CREATED';
ALTER TYPE "UserNotificationType" ADD VALUE 'PITCH_BOOKING_CANCELLED';
