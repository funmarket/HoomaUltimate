-- The athletes' own rules, and their own way to win. Added columns with defaults only, so the
-- code already running keeps writing as before.
ALTER TABLE "ArenaChallenge"
  ADD COLUMN "winRule" TEXT,
  ADD COLUMN "rules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "ArenaChallenge_rules_max" CHECK (cardinality("rules") <= 10);

ALTER TABLE "ArenaOpenChallenge"
  ADD COLUMN "winRule" TEXT,
  ADD COLUMN "rules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "ArenaOpenChallenge_rules_max" CHECK (cardinality("rules") <= 10);
