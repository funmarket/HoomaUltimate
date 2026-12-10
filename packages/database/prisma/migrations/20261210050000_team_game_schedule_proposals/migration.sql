-- CreateEnum
CREATE TYPE "TeamGameScheduleProposalStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "TeamGameScheduleProposal" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "proposedByTeamId" TEXT NOT NULL,
    "proposedByUserId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "placeId" TEXT,
    "venueName" TEXT,
    "address" TEXT,
    "status" "TeamGameScheduleProposalStatus" NOT NULL DEFAULT 'PENDING',
    "respondedByUserId" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamGameScheduleProposal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamGameScheduleProposal_window_check" CHECK ("endsAt" > "startsAt")
);

-- CreateIndex
CREATE INDEX "TeamGameScheduleProposal_gameId_status_createdAt_idx" ON "TeamGameScheduleProposal"("gameId", "status", "createdAt");

-- One open proposal per game
CREATE UNIQUE INDEX "TeamGameScheduleProposal_one_pending_per_game" ON "TeamGameScheduleProposal"("gameId") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "TeamGameScheduleProposal" ADD CONSTRAINT "TeamGameScheduleProposal_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameScheduleProposal" ADD CONSTRAINT "TeamGameScheduleProposal_proposedByTeamId_fkey" FOREIGN KEY ("proposedByTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameScheduleProposal" ADD CONSTRAINT "TeamGameScheduleProposal_proposedByUserId_fkey" FOREIGN KEY ("proposedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameScheduleProposal" ADD CONSTRAINT "TeamGameScheduleProposal_respondedByUserId_fkey" FOREIGN KEY ("respondedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameScheduleProposal" ADD CONSTRAINT "TeamGameScheduleProposal_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
