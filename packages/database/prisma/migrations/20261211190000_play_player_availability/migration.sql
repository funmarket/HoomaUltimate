-- Independent Play player availability: publication and the two intentions
-- (Find a Game / Find a Team) become separate facts on the one listing per user.
-- Additive and backward compatible: "lookingFor" is kept (now nullable and no longer
-- written) so that rows can still be inspected; the API adapter for older clients maps
-- the old exclusive value onto the new fields. "lookingFor" is dropped with that adapter.
ALTER TABLE "PlayPlayerListing"
  ADD COLUMN "isPublished" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "lookingForGame" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lookingForTeam" BOOLEAN NOT NULL DEFAULT false;

-- Every existing row is published; its single intention stays active and nothing else is activated.
UPDATE "PlayPlayerListing"
SET "lookingForGame" = ("lookingFor" = 'GAME'),
    "lookingForTeam" = ("lookingFor" = 'TEAM');

ALTER TABLE "PlayPlayerListing" ALTER COLUMN "lookingFor" DROP NOT NULL;

DROP INDEX "PlayPlayerListing_lookingFor_updatedAt_idx";
CREATE INDEX "PlayPlayerListing_isPublished_updatedAt_idx"
  ON "PlayPlayerListing"("isPublished", "updatedAt");
