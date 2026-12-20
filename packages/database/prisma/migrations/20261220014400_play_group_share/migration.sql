ALTER TABLE "PlayEventDetails" ADD COLUMN "shareHoomaId" TEXT, ADD COLUMN "shareAthletesId" TEXT;
ALTER TABLE "PlayEventDetails"
  ADD CONSTRAINT "PlayEventDetails_shareHoomaId_fkey" FOREIGN KEY ("shareHoomaId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "PlayEventDetails_shareAthletesId_fkey" FOREIGN KEY ("shareAthletesId") REFERENCES "AthletesCommunity"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "PlayEventDetails_one_share_target" CHECK ("shareHoomaId" IS NULL OR "shareAthletesId" IS NULL);
CREATE INDEX "PlayEventDetails_shareHoomaId_idx" ON "PlayEventDetails"("shareHoomaId");
CREATE INDEX "PlayEventDetails_shareAthletesId_idx" ON "PlayEventDetails"("shareAthletesId");
