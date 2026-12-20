CREATE TYPE "PlayPitchSurface" AS ENUM ('NATURAL_GRASS', 'HYBRID', 'SYNTHETIC_TURF', 'HARD_OR_INFORMAL', 'OTHER');

ALTER TABLE "PlayEventDetails"
  ADD COLUMN "venueCountryCode" VARCHAR(2),
  ADD COLUMN "pitchSurface" "PlayPitchSurface",
  ADD COLUMN "pitchContribution" JSONB;
