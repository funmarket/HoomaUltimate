-- Team join request notices: received by managers, accepted and declined for the requester.
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_JOIN_REQUEST_RECEIVED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_JOIN_REQUEST_ACCEPTED';
ALTER TYPE "UserNotificationType" ADD VALUE IF NOT EXISTS 'TEAM_JOIN_REQUEST_DECLINED';
