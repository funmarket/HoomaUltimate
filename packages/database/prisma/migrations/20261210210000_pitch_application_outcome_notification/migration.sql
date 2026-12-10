-- Pitch application outcomes use the existing Global Notifications inbox. Additive enum values only.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'PITCH_APPLICATION_APPROVED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'PITCH_APPLICATION_REJECTED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'PITCH_UPDATE_REJECTED';
ALTER TYPE "UserNotificationContextType" ADD VALUE IF NOT EXISTS 'PITCH_APPLICATION';
