CREATE TYPE "PitchSurfaceType" AS ENUM (
  'ARTIFICIAL_TURF',
  'NATURAL_GRASS',
  'HARD_SURFACE',
  'OTHER'
);

CREATE TYPE "PitchEnvironment" AS ENUM (
  'OUTDOOR',
  'INDOOR',
  'COVERED'
);

CREATE TABLE "PitchResource" (
  "id" TEXT NOT NULL,
  "pitchCapabilityId" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "format" "FootballFormat" NOT NULL,
  "surfaceType" "PitchSurfaceType" NOT NULL,
  "environment" "PitchEnvironment" NOT NULL,
  "floodlit" BOOLEAN NOT NULL DEFAULT false,
  "slotDurationMinutes" INTEGER NOT NULL DEFAULT 60,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PitchResource_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PitchResource_pitchCapabilityId_fkey"
    FOREIGN KEY ("pitchCapabilityId") REFERENCES "PlaceCapability"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PitchResource_name_nonempty" CHECK (length(btrim("name")) > 0),
  CONSTRAINT "PitchResource_slotDurationMinutes_range"
    CHECK ("slotDurationMinutes" BETWEEN 1 AND 1440),
  CONSTRAINT "PitchResource_sortOrder_nonnegative" CHECK ("sortOrder" >= 0)
);

CREATE INDEX "PitchResource_pitchCapabilityId_archivedAt_sortOrder_createdAt_idx"
  ON "PitchResource"("pitchCapabilityId", "archivedAt", "sortOrder", "createdAt");
