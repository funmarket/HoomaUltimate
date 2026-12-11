-- Team discipline card notices and the published-lineup starter notice.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_YELLOW_CARD_ISSUED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_RED_CARD_ISSUED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_CARD_VOIDED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_GAME_FORMATION_STARTER';
