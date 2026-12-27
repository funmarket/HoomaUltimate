-- Athlete Passport: its own publish switch, card link, sports and country. Additive only.
ALTER TYPE "AthletesSport" ADD VALUE 'BADMINTON' BEFORE 'GYM_FITNESS';

ALTER TABLE "ArenaAthletePassport"
  ADD COLUMN "sports" "AthletesSport"[] NOT NULL DEFAULT ARRAY[]::"AthletesSport"[],
  ADD COLUMN "country" TEXT,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "cardLinked" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "ArenaAthletePassport_publishedAt_userId_idx"
  ON "ArenaAthletePassport" ("publishedAt", "userId");

-- Athletes everyone can see in Arena today stay published and linked, once.
INSERT INTO "ArenaAthletePassport" ("userId", "updatedAt")
SELECT "userId", NOW() FROM "ArenaEnrollment"
WHERE "withdrawnAt" IS NULL AND "shownAt" IS NOT NULL
ON CONFLICT ("userId") DO NOTHING;

UPDATE "ArenaAthletePassport" AS passport
SET "publishedAt" = enrollment."shownAt",
    "cardLinked" = true,
    "sports" = ARRAY(
      SELECT "sport" FROM "ArenaEnrollmentSport"
      WHERE "enrollmentId" = enrollment."id" ORDER BY "sport"
    )
FROM "ArenaEnrollment" AS enrollment
WHERE enrollment."userId" = passport."userId"
  AND enrollment."withdrawnAt" IS NULL
  AND enrollment."shownAt" IS NOT NULL;
