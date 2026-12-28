-- Additive only: Kick as a live player, and Esports as a sport and a challenge. The new values
-- are not used here, as PostgreSQL requires.
ALTER TYPE "AthletesSport" ADD VALUE 'ESPORTS' BEFORE 'OTHER';
ALTER TYPE "ArenaChallengeRuleSet" ADD VALUE 'ESPORTS_MATCH_V1' BEFORE 'OWN_HIGHEST_V1';
ALTER TYPE "ArenaStreamProvider" ADD VALUE 'KICK';
