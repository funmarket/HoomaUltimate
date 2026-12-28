-- Every Arena challenge has an exact time (owner decision, 28 December 2026). The undated ones
-- written before this rule were the owner's own tests and are removed with what belongs to them.
DELETE FROM "ArenaOpenChallenge" WHERE "startsAt" IS NULL;
DELETE FROM "ArenaChallenge" WHERE "startsAt" IS NULL;
ALTER TABLE "ArenaChallenge" ALTER COLUMN "startsAt" SET NOT NULL;
ALTER TABLE "ArenaOpenChallenge" ALTER COLUMN "startsAt" SET NOT NULL;
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_TIME_PROPOSED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_TIME_CHANGED';
