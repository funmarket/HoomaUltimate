ALTER TABLE "OfficiatingReport"
  ADD COLUMN "homePenalties" INTEGER,
  ADD COLUMN "awayPenalties" INTEGER,
  ADD CONSTRAINT "OfficiatingReport_shootout_check" CHECK (
    ("homePenalties" IS NULL AND "awayPenalties" IS NULL)
    OR (
      "homePenalties" IS NOT NULL AND "awayPenalties" IS NOT NULL
      AND "homeScore" = "awayScore"
      AND "homePenalties" >= 0 AND "awayPenalties" >= 0
      AND "homePenalties" <> "awayPenalties"
    )
  );
