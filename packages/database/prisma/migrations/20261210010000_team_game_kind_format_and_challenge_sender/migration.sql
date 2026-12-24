-- TeamGame becomes origin-aware: CHALLENGE (linked to one Challenge) or INTERNAL (same Team both sides).
CREATE TYPE "TeamGameKind" AS ENUM ('CHALLENGE', 'INTERNAL');

ALTER TABLE "TeamGame" ADD COLUMN "kind" "TeamGameKind" NOT NULL DEFAULT 'CHALLENGE';
ALTER TABLE "TeamGame" ADD COLUMN "format" "FootballFormat";
UPDATE "TeamGame" g SET "format" = c."format" FROM "TeamChallenge" c WHERE g."challengeId" = c."id";
ALTER TABLE "TeamGame" ALTER COLUMN "format" SET NOT NULL;
ALTER TABLE "TeamGame" ALTER COLUMN "challengeId" DROP NOT NULL;

-- The old distinct-Teams rule is replaced by the kind-aware shape rule below.
ALTER TABLE "TeamGame" DROP CONSTRAINT "TeamGame_different_teams";
ALTER TABLE "TeamGame" ADD CONSTRAINT "TeamGame_kind_shape_check" CHECK (
  ("kind" = 'CHALLENGE' AND "challengeId" IS NOT NULL AND "homeTeamId" <> "awayTeamId")
  OR ("kind" = 'INTERNAL' AND "challengeId" IS NULL AND "homeTeamId" = "awayTeamId")
);

-- Challenge leader messages record which Team the author spoke for. Historical rows stay NULL (never inferred).
ALTER TABLE "TeamChallengeMessage" ADD COLUMN "senderTeamId" TEXT;
ALTER TABLE "TeamChallengeMessage"
  ADD CONSTRAINT "TeamChallengeMessage_senderTeamId_fkey"
  FOREIGN KEY ("senderTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
