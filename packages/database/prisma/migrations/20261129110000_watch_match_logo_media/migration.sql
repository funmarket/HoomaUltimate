ALTER TABLE "WatchEventDetails"
  ADD COLUMN "teamOneLogoMediaId" TEXT,
  ADD COLUMN "teamOneLogoObjectKey" TEXT,
  ADD COLUMN "teamOneLogoContentType" TEXT,
  ADD COLUMN "teamOneLogoSizeBytes" INTEGER,
  ADD COLUMN "teamTwoLogoMediaId" TEXT,
  ADD COLUMN "teamTwoLogoObjectKey" TEXT,
  ADD COLUMN "teamTwoLogoContentType" TEXT,
  ADD COLUMN "teamTwoLogoSizeBytes" INTEGER;

ALTER TABLE "WatchEventDetails"
  ADD CONSTRAINT "WatchEventDetails_teamOneLogo_descriptor_check" CHECK (
    ("teamOneLogoMediaId" IS NULL AND "teamOneLogoObjectKey" IS NULL AND "teamOneLogoContentType" IS NULL AND "teamOneLogoSizeBytes" IS NULL)
    OR ("teamOneLogoMediaId" IS NOT NULL AND "teamOneLogoObjectKey" IS NOT NULL AND "teamOneLogoContentType" = 'image/webp' AND "teamOneLogoSizeBytes" > 0)
  ),
  ADD CONSTRAINT "WatchEventDetails_teamTwoLogo_descriptor_check" CHECK (
    ("teamTwoLogoMediaId" IS NULL AND "teamTwoLogoObjectKey" IS NULL AND "teamTwoLogoContentType" IS NULL AND "teamTwoLogoSizeBytes" IS NULL)
    OR ("teamTwoLogoMediaId" IS NOT NULL AND "teamTwoLogoObjectKey" IS NOT NULL AND "teamTwoLogoContentType" = 'image/webp' AND "teamTwoLogoSizeBytes" > 0)
  );
