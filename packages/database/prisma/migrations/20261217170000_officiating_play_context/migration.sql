ALTER TABLE "OfficiatingMatch" ADD COLUMN "playEventId" TEXT, ADD COLUMN "playFrozenLineup" JSONB;
CREATE UNIQUE INDEX "OfficiatingMatch_playEventId_key" ON "OfficiatingMatch"("playEventId");
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_playEventId_fkey" FOREIGN KEY ("playEventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OfficiatingMatch" DROP CONSTRAINT "OfficiatingMatch_context_check";
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_context_check" CHECK (num_nonnulls("tournamentMatchId", "teamGameId", "privateFixtureId", "playEventId") = 1);
