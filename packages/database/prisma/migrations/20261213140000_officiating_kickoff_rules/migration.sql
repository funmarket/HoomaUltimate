-- Rules frozen at kickoff (additive, local candidate; not applied to any hosted database).
ALTER TABLE "OfficiatingMatch" ADD COLUMN "rulesRevision" INTEGER,
  ADD COLUMN "periodSeconds" INTEGER;

-- Rows kicked off before this migration take the only supported rule set (revision 1, 2 x 45 minutes).
UPDATE "OfficiatingMatch"
SET "rulesRevision" = 1, "periodSeconds" = 2700
WHERE "kickedOffAt" IS NOT NULL;

-- A rule snapshot exists exactly when the match has kicked off, and both values are set together.
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_rules_check" CHECK (
  ("kickedOffAt" IS NULL) = ("rulesRevision" IS NULL)
  AND ("rulesRevision" IS NULL) = ("periodSeconds" IS NULL)
);
