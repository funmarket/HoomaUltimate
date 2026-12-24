-- Additive only. Existing push-up challenges keep their rule set, with no amount and no agreed time or place.
ALTER TYPE "AthletesSport" ADD VALUE 'BOXING' BEFORE 'OTHER';
ALTER TYPE "AthletesSport" ADD VALUE 'MMA' BEFORE 'OTHER';

ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'PULL_UPS_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'RUN_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'CYCLE_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'SWIM_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'TENNIS_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'BOXING_MATCH_V1';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'MMA_MATCH_V1';

ALTER TABLE "ArenaChallenge"
  ADD COLUMN "amount" INTEGER,
  ADD COLUMN "startsAt" TIMESTAMP(3),
  ADD COLUMN "place" TEXT,
  ADD CONSTRAINT "ArenaChallenge_amount_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "ArenaChallenge_place_check" CHECK (char_length("place") BETWEEN 1 AND 120);
