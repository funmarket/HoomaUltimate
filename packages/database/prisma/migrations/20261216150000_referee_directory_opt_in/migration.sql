ALTER TABLE "UserPresentation" ADD COLUMN "refereeDirectoryOptIn" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "UserPresentation_refereeDirectoryOptIn_username_idx" ON "UserPresentation"("refereeDirectoryOptIn", "username");
