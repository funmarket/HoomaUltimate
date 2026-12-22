-- AlterTable
ALTER TABLE "PlayEventDetails" ADD COLUMN "lineupManagerUserId" TEXT;

-- CreateIndex
CREATE INDEX "PlayEventDetails_lineupManagerUserId_idx" ON "PlayEventDetails"("lineupManagerUserId");

-- AddForeignKey
ALTER TABLE "PlayEventDetails" ADD CONSTRAINT "PlayEventDetails_lineupManagerUserId_fkey" FOREIGN KEY ("lineupManagerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
