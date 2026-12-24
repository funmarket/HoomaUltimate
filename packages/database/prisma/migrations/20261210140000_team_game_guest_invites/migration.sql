-- CreateEnum
CREATE TYPE "TeamGameGuestInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "TeamGameGuestInvite" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "side" "TeamGameSide" NOT NULL,
    "invitedUserId" TEXT NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "status" "TeamGameGuestInviteStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "TeamGameGuestInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameGuestInvite_gameId_invitedUserId_key" ON "TeamGameGuestInvite"("gameId", "invitedUserId");

-- CreateIndex
CREATE INDEX "TeamGameGuestInvite_invitedUserId_status_createdAt_idx" ON "TeamGameGuestInvite"("invitedUserId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "TeamGameGuestInvite_gameId_side_status_idx" ON "TeamGameGuestInvite"("gameId", "side", "status");

-- AddForeignKey
ALTER TABLE "TeamGameGuestInvite" ADD CONSTRAINT "TeamGameGuestInvite_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameGuestInvite" ADD CONSTRAINT "TeamGameGuestInvite_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameGuestInvite" ADD CONSTRAINT "TeamGameGuestInvite_invitedUserId_fkey" FOREIGN KEY ("invitedUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameGuestInvite" ADD CONSTRAINT "TeamGameGuestInvite_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
