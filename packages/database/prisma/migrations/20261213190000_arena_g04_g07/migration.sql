CREATE TYPE "ArenaChallengeRuleSet" AS ENUM ('PUSH_UPS_60_SECONDS_V1');
CREATE TYPE "ArenaChallengeStatus" AS ENUM (
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'RESULT_PENDING',
  'COMPLETED',
  'DISPUTED'
);
CREATE TYPE "ArenaResultProposalStatus" AS ENUM (
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'DISPUTED',
  'SUPERSEDED'
);

CREATE TABLE "ArenaChallenge" (
  "id" TEXT NOT NULL,
  "sport" "AthletesSport" NOT NULL,
  "ruleSet" "ArenaChallengeRuleSet" NOT NULL,
  "challengerUserId" TEXT NOT NULL,
  "challengedUserId" TEXT NOT NULL,
  "pairKey" TEXT NOT NULL,
  "status" "ArenaChallengeStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "respondedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ArenaChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ArenaChallenge_distinct_participants_check"
    CHECK ("challengerUserId" <> "challengedUserId")
);

CREATE TABLE "ArenaChallengeResultProposal" (
  "id" TEXT NOT NULL,
  "challengeId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "submittedByUserId" TEXT NOT NULL,
  "challengerRepetitions" INTEGER NOT NULL,
  "challengedRepetitions" INTEGER NOT NULL,
  "status" "ArenaResultProposalStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "respondedByUserId" TEXT,
  "respondedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArenaChallengeResultProposal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ArenaChallengeResultProposal_nonnegative_scores_check"
    CHECK ("challengerRepetitions" >= 0 AND "challengedRepetitions" >= 0),
  CONSTRAINT "ArenaChallengeResultProposal_positive_revision_check"
    CHECK ("revision" > 0)
);

CREATE INDEX "ArenaChallenge_challengerUserId_status_createdAt_idx"
  ON "ArenaChallenge"("challengerUserId", "status", "createdAt" DESC, "id" DESC);
CREATE INDEX "ArenaChallenge_challengedUserId_status_createdAt_idx"
  ON "ArenaChallenge"("challengedUserId", "status", "createdAt" DESC, "id" DESC);
CREATE INDEX "ArenaChallenge_sport_pairKey_status_idx"
  ON "ArenaChallenge"("sport", "pairKey", "status");
CREATE UNIQUE INDEX "ArenaChallenge_one_pending_pair_sport_key"
  ON "ArenaChallenge"("sport", "pairKey") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "ArenaChallengeResultProposal_challengeId_revision_key"
  ON "ArenaChallengeResultProposal"("challengeId", "revision");
CREATE INDEX "ArenaChallengeResultProposal_challengeId_status_revision_idx"
  ON "ArenaChallengeResultProposal"("challengeId", "status", "revision" DESC);
CREATE UNIQUE INDEX "ArenaChallengeResultProposal_one_pending_per_challenge_key"
  ON "ArenaChallengeResultProposal"("challengeId") WHERE "status" = 'PENDING_CONFIRMATION';

ALTER TABLE "ArenaChallenge"
  ADD CONSTRAINT "ArenaChallenge_challengerUserId_fkey"
  FOREIGN KEY ("challengerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ArenaChallenge_challengedUserId_fkey"
  FOREIGN KEY ("challengedUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaChallengeResultProposal"
  ADD CONSTRAINT "ArenaChallengeResultProposal_challengeId_fkey"
  FOREIGN KEY ("challengeId") REFERENCES "ArenaChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ArenaChallengeResultProposal_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ArenaChallengeResultProposal_respondedByUserId_fkey"
  FOREIGN KEY ("respondedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TYPE "UserNotificationContextType" ADD VALUE 'ARENA';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_RECEIVED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_ACCEPTED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_DECLINED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_CANCELLED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_EXPIRED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_RESULT_PROPOSED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_RESULT_CONFIRMED';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_RESULT_DISPUTED';
