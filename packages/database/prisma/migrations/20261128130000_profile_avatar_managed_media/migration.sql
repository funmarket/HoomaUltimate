ALTER TABLE "UserPresentation"
  ADD COLUMN "avatarMediaId" TEXT,
  ADD COLUMN "avatarObjectKey" TEXT,
  ADD COLUMN "avatarContentType" TEXT,
  ADD COLUMN "avatarSizeBytes" INTEGER;

ALTER TABLE "UserPresentation" ADD CONSTRAINT "UserPresentation_avatar_source_check" CHECK (
  ("avatarMediaId" IS NULL AND "avatarObjectKey" IS NULL AND "avatarContentType" IS NULL AND "avatarSizeBytes" IS NULL)
  OR ("photoUrl" IS NOT NULL AND "avatarMediaId" IS NOT NULL AND "avatarObjectKey" IS NOT NULL AND "avatarContentType" = 'image/webp' AND "avatarSizeBytes" > 0)
);
CREATE UNIQUE INDEX "UserPresentation_avatarMediaId_key" ON "UserPresentation"("avatarMediaId");
