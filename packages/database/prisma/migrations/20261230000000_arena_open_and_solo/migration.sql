-- Additive only: every column is nullable, so the running API keeps reading and writing.
-- New sports and challenge types, an athlete's own challenge, challenges without an opponent
-- yet, and lives of one athlete. The new enum values are not used here, as PostgreSQL requires.

CREATE TYPE "ArenaOpenAudience" AS ENUM ('EVERYONE', 'LINK');

CREATE TYPE "ArenaSoloKind" AS ENUM ('TRAINING', 'LESSON', 'ADVICE', 'JAM_CYPHER', 'OTHER');

ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'TENNIS_MATCH_V2';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'FOOTBALL_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'BASKETBALL_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'HANDBALL_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'PADEL_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'BADMINTON_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'OWN_HIGHEST_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'OWN_FASTEST_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'OWN_LONGEST_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'OWN_BEST_V1';
ALTER TYPE "AthletesSport" ADD VALUE 'HANDBALL';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_OPEN_TAKEN';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_OPEN_CHOSEN';
ALTER TABLE "ArenaChallenge" ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ADD COLUMN     "title" TEXT;

CREATE TABLE "ArenaChallengeReport" (
    "challengeId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaChallengeReport_pkey" PRIMARY KEY ("challengeId","reporterUserId")
);

CREATE TABLE "ArenaOpenChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "audience" "ArenaOpenAudience" NOT NULL,
    "sport" "AthletesSport" NOT NULL,
    "ruleSet" "ArenaChallengeRuleSet" NOT NULL,
    "amount" INTEGER,
    "title" TEXT,
    "startsAt" TIMESTAMP(3),
    "place" TEXT,
    "decidedBy" "ArenaChallengeDecider" NOT NULL,
    "visibility" "ArenaChallengeVisibility" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "challengeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaOpenChallenge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArenaOpenChallengeTaker" (
    "openChallengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaOpenChallengeTaker_pkey" PRIMARY KEY ("openChallengeId","userId")
);

CREATE TABLE "ArenaOpenChallengeReport" (
    "openChallengeId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaOpenChallengeReport_pkey" PRIMARY KEY ("openChallengeId","reporterUserId")
);

CREATE TABLE "ArenaSoloLive" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ArenaSoloKind" NOT NULL,
    "name" TEXT NOT NULL,
    "provider" "ArenaStreamProvider" NOT NULL,
    "ref" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaSoloLive_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArenaSoloLiveCircle" (
    "soloLiveId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaSoloLiveCircle_pkey" PRIMARY KEY ("soloLiveId","userId")
);

CREATE TABLE "ArenaSoloLiveReport" (
    "soloLiveId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaSoloLiveReport_pkey" PRIMARY KEY ("soloLiveId","reporterUserId")
);

CREATE INDEX "ArenaChallengeReport_reporterUserId_idx" ON "ArenaChallengeReport"("reporterUserId");
CREATE UNIQUE INDEX "ArenaOpenChallenge_challengeId_key" ON "ArenaOpenChallenge"("challengeId");
CREATE INDEX "ArenaOpenChallenge_audience_closedAt_createdAt_id_idx" ON "ArenaOpenChallenge"("audience", "closedAt", "createdAt", "id");
CREATE INDEX "ArenaOpenChallenge_userId_closedAt_createdAt_idx" ON "ArenaOpenChallenge"("userId", "closedAt", "createdAt");
CREATE INDEX "ArenaOpenChallengeTaker_userId_idx" ON "ArenaOpenChallengeTaker"("userId");
CREATE INDEX "ArenaOpenChallengeReport_reporterUserId_idx" ON "ArenaOpenChallengeReport"("reporterUserId");
CREATE INDEX "ArenaSoloLive_finishedAt_startedAt_idx" ON "ArenaSoloLive"("finishedAt", "startedAt");
CREATE INDEX "ArenaSoloLive_userId_startedAt_idx" ON "ArenaSoloLive"("userId", "startedAt");
CREATE INDEX "ArenaSoloLiveCircle_userId_idx" ON "ArenaSoloLiveCircle"("userId");
CREATE INDEX "ArenaSoloLiveReport_reporterUserId_idx" ON "ArenaSoloLiveReport"("reporterUserId");
ALTER TABLE "ArenaChallengeReport" ADD CONSTRAINT "ArenaChallengeReport_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "ArenaChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaChallengeReport" ADD CONSTRAINT "ArenaChallengeReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallenge" ADD CONSTRAINT "ArenaOpenChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallenge" ADD CONSTRAINT "ArenaOpenChallenge_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "ArenaChallenge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallengeTaker" ADD CONSTRAINT "ArenaOpenChallengeTaker_openChallengeId_fkey" FOREIGN KEY ("openChallengeId") REFERENCES "ArenaOpenChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallengeTaker" ADD CONSTRAINT "ArenaOpenChallengeTaker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallengeReport" ADD CONSTRAINT "ArenaOpenChallengeReport_openChallengeId_fkey" FOREIGN KEY ("openChallengeId") REFERENCES "ArenaOpenChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaOpenChallengeReport" ADD CONSTRAINT "ArenaOpenChallengeReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaSoloLive" ADD CONSTRAINT "ArenaSoloLive_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaSoloLiveCircle" ADD CONSTRAINT "ArenaSoloLiveCircle_soloLiveId_fkey" FOREIGN KEY ("soloLiveId") REFERENCES "ArenaSoloLive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaSoloLiveCircle" ADD CONSTRAINT "ArenaSoloLiveCircle_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaSoloLiveReport" ADD CONSTRAINT "ArenaSoloLiveReport_soloLiveId_fkey" FOREIGN KEY ("soloLiveId") REFERENCES "ArenaSoloLive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaSoloLiveReport" ADD CONSTRAINT "ArenaSoloLiveReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

