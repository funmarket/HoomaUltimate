-- Play game notices: organiser cancellation, waitlist promotion, invitation received.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'EVENT_CANCELLED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'EVENT_WAITLIST_PROMOTED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'EVENT_INVITATION_RECEIVED';
