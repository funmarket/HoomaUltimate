ALTER TABLE "WatchCulturalEventDetails"
  ADD COLUMN "posterMediaId" TEXT,
  ADD COLUMN "posterObjectKey" TEXT,
  ADD COLUMN "posterContentType" TEXT,
  ADD COLUMN "posterSizeBytes" INTEGER;

CREATE UNIQUE INDEX "WatchCulturalEventDetails_posterMediaId_key"
  ON "WatchCulturalEventDetails"("posterMediaId");

ALTER TABLE "WatchCulturalEventDetails"
  ADD CONSTRAINT "WatchCulturalEventDetails_poster_descriptor_complete_chk"
  CHECK (
    (
      "posterMediaId" IS NULL AND
      "posterObjectKey" IS NULL AND
      "posterContentType" IS NULL AND
      "posterSizeBytes" IS NULL
    ) OR (
      "posterMediaId" IS NOT NULL AND
      "posterObjectKey" IS NOT NULL AND
      "posterContentType" = 'image/webp' AND
      "posterSizeBytes" > 0
    )
  );
