-- CreateTable
CREATE TABLE "TournamentMatchResultRevision" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "homePenalties" INTEGER,
    "awayPenalties" INTEGER,
    "winnerEntryId" TEXT NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "reason" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentMatchResultRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TournamentMatchResultRevision_matchId_revision_key" ON "TournamentMatchResultRevision"("matchId", "revision");

-- AddForeignKey
ALTER TABLE "TournamentMatchResultRevision" ADD CONSTRAINT "TournamentMatchResultRevision_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "TournamentMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchResultRevision" ADD CONSTRAINT "TournamentMatchResultRevision_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariants the application also enforces, kept at the database boundary.
ALTER TABLE "TournamentMatchResultRevision" ADD CONSTRAINT "TournamentMatchResultRevision_check" CHECK (
  "revision" >= 1
  AND "homeScore" >= 0 AND "awayScore" >= 0
  AND ("homePenalties" IS NULL) = ("awayPenalties" IS NULL)
  AND ("homePenalties" IS NULL OR ("homePenalties" >= 0 AND "awayPenalties" >= 0))
  AND (("revision" = 1) = ("reason" IS NULL))
);
