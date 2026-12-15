CREATE TYPE "OfficiatingAdvancementMethod" AS ENUM ('ADVANCEMENT_BETTER_STATS', 'ADVANCEMENT_COIN_TOSS');
CREATE TYPE "TournamentAdvancementMethod" AS ENUM ('ADVANCEMENT_BETTER_STATS', 'ADVANCEMENT_COIN_TOSS');

ALTER TABLE "OfficiatingMatch" ADD COLUMN "knockoutDecisionDeadlineAt" TIMESTAMP(3);
CREATE INDEX "OfficiatingMatch_knockoutDecisionDeadlineAt_idx" ON "OfficiatingMatch"("knockoutDecisionDeadlineAt");

ALTER TABLE "OfficiatingReport"
  ADD COLUMN "advancementWinnerSide" "OfficiatingSide",
  ADD COLUMN "advancementMethod" "OfficiatingAdvancementMethod",
  ADD COLUMN "advancementEvidence" JSONB;

ALTER TABLE "TournamentMatch" ADD COLUMN "advancementMethod" "TournamentAdvancementMethod";
ALTER TABLE "TournamentMatchResultRevision" ADD COLUMN "advancementMethod" "TournamentAdvancementMethod";
