-- Officiating match context: a Referee Board belongs to exactly one owning context. A Tournament fixture
-- (TournamentMatch, Tournament's authority) or a Teams game (TeamGame, Teams' authority). Each context keeps its own
-- real foreign key, so PostgreSQL enforces integrity for both; no polymorphic reference is introduced.

-- AlterTable: tournamentMatchId becomes optional; teamGameId is the second context.
ALTER TABLE "OfficiatingMatch" ALTER COLUMN "tournamentMatchId" DROP NOT NULL;
ALTER TABLE "OfficiatingMatch" ADD COLUMN "teamGameId" TEXT;

-- CreateIndex: one board per TeamGame (tournamentMatchId keeps its existing unique index).
CREATE UNIQUE INDEX "OfficiatingMatch_teamGameId_key" ON "OfficiatingMatch"("teamGameId");

-- AddForeignKey: Restrict, so a TeamGame with a board history cannot be removed through the board.
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_teamGameId_fkey" FOREIGN KEY ("teamGameId") REFERENCES "TeamGame"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one owning context per board.
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_context_check" CHECK (num_nonnulls("tournamentMatchId", "teamGameId") = 1);
