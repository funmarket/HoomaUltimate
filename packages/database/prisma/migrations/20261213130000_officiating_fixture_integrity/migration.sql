-- Stoppage totals are kept per period. Pre-release: the single counter from the first Referee Board migration held
-- no production data, so it is replaced rather than carried forward.
ALTER TABLE "OfficiatingMatch" DROP CONSTRAINT "OfficiatingMatch_check";

ALTER TABLE "OfficiatingMatch"
  DROP COLUMN "stoppageSeconds",
  ADD COLUMN "firstHalfStoppageSeconds" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "secondHalfStoppageSeconds" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_check" CHECK (
  "elapsedBeforePeriodSeconds" >= 0
  AND "firstHalfStoppageSeconds" >= 0
  AND "secondHalfStoppageSeconds" >= 0
  AND "announcedAddedMinutes" >= 0
  AND "revision" >= 0
  AND ("phase" IN ('FIRST_HALF', 'SECOND_HALF')) = ("periodStartedAt" IS NOT NULL)
  AND ("stoppageStartedAt" IS NULL OR "periodStartedAt" IS NOT NULL)
);

-- CreateEnum
CREATE TYPE "TournamentLineupRole" AS ENUM ('STARTER', 'BENCH');

-- CreateTable: the frozen fixture lineup, owned by Tournament.
CREATE TABLE "TournamentMatchLineup" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "TournamentLineupRole" NOT NULL,
    "frozenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "frozenByUserId" TEXT NOT NULL,

    CONSTRAINT "TournamentMatchLineup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TournamentMatchLineup_matchId_userId_key" ON "TournamentMatchLineup"("matchId", "userId");

-- CreateIndex
CREATE INDEX "TournamentMatchLineup_matchId_entryId_idx" ON "TournamentMatchLineup"("matchId", "entryId");

-- AddForeignKey
ALTER TABLE "TournamentMatchLineup" ADD CONSTRAINT "TournamentMatchLineup_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "TournamentMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchLineup" ADD CONSTRAINT "TournamentMatchLineup_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "TournamentEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchLineup" ADD CONSTRAINT "TournamentMatchLineup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchLineup" ADD CONSTRAINT "TournamentMatchLineup_frozenByUserId_fkey" FOREIGN KEY ("frozenByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
