CREATE TABLE "TeamGameUnofficialResult" (
    "gameId" TEXT NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "proposedBySide" "TeamGameSide" NOT NULL,
    "proposedByUserId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    CONSTRAINT "TeamGameUnofficialResult_pkey" PRIMARY KEY ("gameId"),
    CONSTRAINT "TeamGameUnofficialResult_scores_check" CHECK ("homeScore" BETWEEN 0 AND 99 AND "awayScore" BETWEEN 0 AND 99),
    CONSTRAINT "TeamGameUnofficialResult_revision_check" CHECK ("revision" > 0),
    CONSTRAINT "TeamGameUnofficialResult_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
