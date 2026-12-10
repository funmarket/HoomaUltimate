-- Team game check-in reminder notice (Worker-queued, one per squad member not yet checked in).
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_GAME_CHECK_IN_OPEN';
