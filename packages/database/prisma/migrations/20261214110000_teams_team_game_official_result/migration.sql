-- Teams-owned official result of a TeamGame: the score and the sporting facts a confirmed official report produced.
-- Additive. One result per game and one per report reference; the game and the fact rows are never rewritten here.

-- CreateEnum
CREATE TYPE "TeamGameFactRole" AS ENUM ('PLAYER', 'REFEREE');

-- CreateTable
CREATE TABLE "TeamGameOfficialResult" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reportRef" TEXT NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamGameOfficialResult_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamGameOfficialResult_scores_check" CHECK ("homeScore" >= 0 AND "awayScore" >= 0),
    CONSTRAINT "TeamGameOfficialResult_revision_check" CHECK ("revision" >= 1)
);

-- CreateTable
CREATE TABLE "TeamGameOfficialFact" (
    "id" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "TeamGameFactRole" NOT NULL,
    "side" "TeamGameSide",
    "appearance" BOOLEAN NOT NULL DEFAULT false,
    "goals" INTEGER NOT NULL DEFAULT 0,
    "yellowCards" INTEGER NOT NULL DEFAULT 0,
    "redCards" INTEGER NOT NULL DEFAULT 0,
    "fouls" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamGameOfficialFact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamGameOfficialFact_counts_check" CHECK (
        "goals" >= 0 AND "yellowCards" >= 0 AND "redCards" >= 0 AND "fouls" >= 0
    ),
    -- The referee's fact is refereeing only: no side, no appearance, no sporting counts.
    CONSTRAINT "TeamGameOfficialFact_referee_check" CHECK (
        "role" <> 'REFEREE' OR ("side" IS NULL AND NOT "appearance" AND "goals" = 0 AND "yellowCards" = 0 AND "redCards" = 0 AND "fouls" = 0)
    ),
    -- A player's fact always names the side they featured for.
    CONSTRAINT "TeamGameOfficialFact_player_side_check" CHECK ("role" <> 'PLAYER' OR "side" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameOfficialResult_gameId_revision_key" ON "TeamGameOfficialResult"("gameId", "revision");
CREATE UNIQUE INDEX "TeamGameOfficialResult_reportRef_key" ON "TeamGameOfficialResult"("reportRef");
CREATE UNIQUE INDEX "TeamGameOfficialFact_resultId_userId_role_key" ON "TeamGameOfficialFact"("resultId", "userId", "role");

-- AddForeignKey
ALTER TABLE "TeamGameOfficialResult" ADD CONSTRAINT "TeamGameOfficialResult_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamGameOfficialResult" ADD CONSTRAINT "TeamGameOfficialResult_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamGameOfficialFact" ADD CONSTRAINT "TeamGameOfficialFact_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "TeamGameOfficialResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamGameOfficialFact" ADD CONSTRAINT "TeamGameOfficialFact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
