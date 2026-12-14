-- A confirmed league draw is completed with no winner. The existing check required a winner on every completed
-- match, so it is replaced: a completed match has a winner, except a level, shootout-free draw. Knockout matches
-- still need a winner; the service refuses a knockout level score without penalties before it is written.
ALTER TABLE "TournamentMatch" DROP CONSTRAINT "TournamentMatch_result_check";

ALTER TABLE "TournamentMatch" ADD CONSTRAINT "TournamentMatch_result_check" CHECK (
  "round" >= 1 AND "position" >= 1
  AND ("homeScore" IS NULL) = ("awayScore" IS NULL)
  AND ("homeScore" IS NULL OR ("homeScore" >= 0 AND "awayScore" >= 0))
  AND ("homePenalties" IS NULL) = ("awayPenalties" IS NULL)
  AND ("homePenalties" IS NULL OR ("homePenalties" >= 0 AND "awayPenalties" >= 0))
  AND (
    ("winnerEntryId" IS NULL) = ("completedAt" IS NULL)
    OR (
      "winnerEntryId" IS NULL
      AND "completedAt" IS NOT NULL
      AND "homeScore" = "awayScore"
      AND "homePenalties" IS NULL
    )
  )
);
