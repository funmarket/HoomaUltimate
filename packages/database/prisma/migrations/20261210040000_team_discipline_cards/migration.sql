-- CreateEnum
CREATE TYPE "TeamDisciplineCardKind" AS ENUM ('YELLOW', 'RED');

-- CreateTable
CREATE TABLE "TeamDisciplineCard" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "TeamDisciplineCardKind" NOT NULL,
    "issuedByUserId" TEXT NOT NULL,
    "gameId" TEXT,
    "reason" TEXT NOT NULL,
    "suspendedUntil" TIMESTAMP(3),
    "consumedByRedId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByUserId" TEXT,
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamDisciplineCard_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamDisciplineCard_kind_shape_check" CHECK (
      ("kind" = 'RED' AND "suspendedUntil" IS NOT NULL AND "consumedByRedId" IS NULL)
      OR ("kind" = 'YELLOW' AND "suspendedUntil" IS NULL)
    )
);

-- CreateIndex
CREATE INDEX "TeamDisciplineCard_teamId_userId_createdAt_idx" ON "TeamDisciplineCard"("teamId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "TeamDisciplineCard_teamId_userId_kind_voidedAt_idx" ON "TeamDisciplineCard"("teamId", "userId", "kind", "voidedAt");

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_voidedByUserId_fkey" FOREIGN KEY ("voidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDisciplineCard" ADD CONSTRAINT "TeamDisciplineCard_consumedByRedId_fkey" FOREIGN KEY ("consumedByRedId") REFERENCES "TeamDisciplineCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
