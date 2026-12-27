-- Arena: the crowd decides live challenges, the two athletes confirm the others, and Dance.
-- Additive: new values, one new type, nullable or defaulted columns, one new table.
ALTER TYPE "AthletesSport" ADD VALUE 'DANCE' BEFORE 'OTHER';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'DANCE_BATTLE_V1';
ALTER TYPE "ArenaResultResolution" ADD VALUE 'NO_SHOW';
ALTER TYPE "ArenaResultResolution" ADD VALUE 'NO_RESULT';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_SETTLE_PROPOSED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_NO_RESULT';

CREATE TYPE "ArenaChallengeDecider" AS ENUM ('CROWD', 'ATHLETES');
ALTER TABLE "ArenaChallenge"
  ADD COLUMN "decidedBy" "ArenaChallengeDecider" NOT NULL DEFAULT 'ATHLETES',
  ADD COLUMN "settleAt" TIMESTAMP(3),
  ADD COLUMN "settleByUserId" TEXT,
  ADD COLUMN "challengerVotes" INTEGER,
  ADD COLUMN "challengedVotes" INTEGER;
CREATE INDEX "ArenaChallenge_visibility_status_resolvedAt_id_idx"
  ON "ArenaChallenge"("visibility", "status", "resolvedAt", "id");
CREATE INDEX "ArenaChallenge_status_decidedBy_startsAt_idx"
  ON "ArenaChallenge"("status", "decidedBy", "startsAt");

CREATE TABLE "ArenaStreamReport" (
  "challengeId" TEXT NOT NULL,
  "streamUserId" TEXT NOT NULL,
  "reporterUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArenaStreamReport_pkey" PRIMARY KEY ("challengeId", "streamUserId", "reporterUserId"),
  CONSTRAINT "ArenaStreamReport_challengeId_fkey" FOREIGN KEY ("challengeId")
    REFERENCES "ArenaChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArenaStreamReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ArenaStreamReport_reporterUserId_idx" ON "ArenaStreamReport"("reporterUserId");

-- "crowdWinnerUserId" becomes the one place that says who won, however it was decided.
UPDATE "ArenaChallenge" AS challenge
SET "crowdWinnerUserId" = CASE
      SIGN(result."challengerRepetitions" - result."challengedRepetitions")
        * CASE WHEN challenge."ruleSet"::text IN ('RUN_V1', 'CYCLE_V1', 'SWIM_V1') THEN -1 ELSE 1 END
      WHEN 1 THEN challenge."challengerUserId"
      WHEN -1 THEN challenge."challengedUserId"
    END,
    "resolution" = COALESCE(challenge."resolution", 'MATCHED_REPORTS'),
    "resolvedAt" = COALESCE(challenge."resolvedAt", result."respondedAt", challenge."updatedAt")
FROM (
  SELECT DISTINCT ON ("challengeId") *
  FROM "ArenaChallengeResultProposal" WHERE "status" = 'CONFIRMED'
  ORDER BY "challengeId", "revision" DESC
) AS result
WHERE result."challengeId" = challenge."id"
  AND challenge."status" = 'COMPLETED'
  AND challenge."crowdWinnerUserId" IS NULL;

-- Votes already counted keep their count; a vote running now stays the crowd's to decide.
UPDATE "ArenaChallenge" AS challenge
SET "challengerVotes" = (
      SELECT COUNT(*) FROM "ArenaChallengeVote" vote
      WHERE vote."challengeId" = challenge."id" AND vote."choiceUserId" = challenge."challengerUserId"
    ),
    "challengedVotes" = (
      SELECT COUNT(*) FROM "ArenaChallengeVote" vote
      WHERE vote."challengeId" = challenge."id" AND vote."choiceUserId" = challenge."challengedUserId"
    )
WHERE challenge."voteSettledAt" IS NOT NULL;
UPDATE "ArenaChallenge" SET "decidedBy" = 'CROWD'
WHERE "voteClosesAt" IS NOT NULL
  AND ("voteSettledAt" IS NULL OR "resolution" = 'CROWD_VOTE');

-- Results that waited for an admin can now be settled live, or end without a result.
UPDATE "ArenaChallenge" SET "resultDueAt" = NOW() + INTERVAL '7 days' WHERE "status" = 'DISPUTED';
