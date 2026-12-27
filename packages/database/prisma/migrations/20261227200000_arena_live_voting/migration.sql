-- Live challenge voting. Additive only: new values, nullable columns and one new table.
ALTER TYPE "ArenaResultResolution" ADD VALUE 'CROWD_VOTE';
ALTER TYPE "UserNotificationType" ADD VALUE 'ARENA_CHALLENGE_LIVE';

ALTER TABLE "ArenaChallenge"
  ADD COLUMN "voteClosesAt" TIMESTAMP(3),
  ADD COLUMN "voteSettledAt" TIMESTAMP(3),
  ADD COLUMN "crowdWinnerUserId" TEXT;
CREATE INDEX "ArenaChallenge_status_voteSettledAt_voteClosesAt_idx"
  ON "ArenaChallenge"("status", "voteSettledAt", "voteClosesAt");

ALTER TABLE "ArenaChallengeStream" ADD COLUMN "finishedAt" TIMESTAMP(3);
CREATE INDEX "ArenaChallengeStream_liveAt_idx" ON "ArenaChallengeStream"("liveAt");

CREATE TABLE "ArenaChallengeVote" (
  "challengeId" TEXT NOT NULL,
  "voterUserId" TEXT NOT NULL,
  "choiceUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ArenaChallengeVote_pkey" PRIMARY KEY ("challengeId", "voterUserId"),
  CONSTRAINT "ArenaChallengeVote_challengeId_fkey" FOREIGN KEY ("challengeId")
    REFERENCES "ArenaChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArenaChallengeVote_voterUserId_fkey" FOREIGN KEY ("voterUserId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ArenaChallengeVote_voterUserId_idx" ON "ArenaChallengeVote"("voterUserId");
