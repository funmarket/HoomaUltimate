-- Additive only. Every athlete starts hidden and every existing challenge stays private.
CREATE TYPE "ArenaChallengeVisibility" AS ENUM ('PRIVATE', 'PUBLIC');

ALTER TABLE "ArenaEnrollment" ADD COLUMN "shownAt" TIMESTAMP(3);

ALTER TABLE "ArenaChallenge"
  ADD COLUMN "visibility" "ArenaChallengeVisibility" NOT NULL DEFAULT 'PRIVATE';

CREATE INDEX "ArenaEnrollment_shownAt_id_idx" ON "ArenaEnrollment"("shownAt", "id");
CREATE INDEX "ArenaChallenge_visibility_respondedAt_id_idx" ON "ArenaChallenge"("visibility", "respondedAt", "id");
