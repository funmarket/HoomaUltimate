-- Team game notices: guest invitation, schedule proposal, Coach cancellation.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_GAME_GUEST_INVITED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_GAME_SCHEDULE_PROPOSED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_GAME_CANCELLED';
