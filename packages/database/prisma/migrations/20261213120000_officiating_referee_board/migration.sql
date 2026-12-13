-- Referee Board officiating state. Additive only: new enums and tables, no change to existing rows.
-- Fixture identity and result authority stay in TournamentMatch / TournamentMatchResultRevision.

-- CreateEnum
CREATE TYPE "OfficiatingPhase" AS ENUM ('READY', 'FIRST_HALF', 'HALF_TIME', 'SECOND_HALF', 'FULL_TIME');

-- CreateEnum
CREATE TYPE "OfficiatingAssignmentStatus" AS ENUM ('PENDING', 'ACTIVE', 'DECLINED', 'REVOKED');

-- CreateEnum
CREATE TYPE "OfficiatingSide" AS ENUM ('HOME', 'AWAY');

-- CreateEnum
CREATE TYPE "OfficiatingEventKind" AS ENUM ('GOAL', 'FOUL', 'CARD', 'SUB');

-- CreateEnum
CREATE TYPE "OfficiatingCardKind" AS ENUM ('WARNING', 'YELLOW', 'RED');

-- CreateTable
CREATE TABLE "OfficiatingMatch" (
    "id" TEXT NOT NULL,
    "tournamentMatchId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "phase" "OfficiatingPhase" NOT NULL DEFAULT 'READY',
    "periodStartedAt" TIMESTAMP(3),
    "elapsedBeforePeriodSeconds" INTEGER NOT NULL DEFAULT 0,
    "kickedOffAt" TIMESTAMP(3),
    "stoppageStartedAt" TIMESTAMP(3),
    "stoppageSeconds" INTEGER NOT NULL DEFAULT 0,
    "announcedAddedMinutes" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficiatingMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficiatingAssignment" (
    "id" TEXT NOT NULL,
    "officiatingMatchId" TEXT NOT NULL,
    "officialUserId" TEXT NOT NULL,
    "appointedByUserId" TEXT NOT NULL,
    "status" "OfficiatingAssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "respondedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfficiatingAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficiatingEvent" (
    "id" TEXT NOT NULL,
    "officiatingMatchId" TEXT NOT NULL,
    "commandKey" TEXT NOT NULL,
    "kind" "OfficiatingEventKind" NOT NULL,
    "side" "OfficiatingSide",
    "playerUserId" TEXT,
    "incomingUserId" TEXT,
    "cardKind" "OfficiatingCardKind",
    "foulEventId" TEXT,
    "periodNumber" INTEGER NOT NULL,
    "clockSeconds" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfficiatingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OfficiatingMatch_tournamentMatchId_key" ON "OfficiatingMatch"("tournamentMatchId");

-- CreateIndex
CREATE INDEX "OfficiatingAssignment_officiatingMatchId_status_idx" ON "OfficiatingAssignment"("officiatingMatchId", "status");

-- CreateIndex
CREATE INDEX "OfficiatingAssignment_officialUserId_idx" ON "OfficiatingAssignment"("officialUserId");

-- One open appointment per fixture: a PENDING or ACTIVE official. Pending never grants control on its own.
CREATE UNIQUE INDEX "OfficiatingAssignment_one_open_per_match" ON "OfficiatingAssignment"("officiatingMatchId")
  WHERE "status" IN ('PENDING', 'ACTIVE');

-- CreateIndex
CREATE UNIQUE INDEX "OfficiatingEvent_officiatingMatchId_commandKey_key" ON "OfficiatingEvent"("officiatingMatchId", "commandKey");

-- CreateIndex
CREATE INDEX "OfficiatingEvent_officiatingMatchId_revision_idx" ON "OfficiatingEvent"("officiatingMatchId", "revision");

-- AddForeignKey
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_tournamentMatchId_fkey" FOREIGN KEY ("tournamentMatchId") REFERENCES "TournamentMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingAssignment" ADD CONSTRAINT "OfficiatingAssignment_officiatingMatchId_fkey" FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingAssignment" ADD CONSTRAINT "OfficiatingAssignment_officialUserId_fkey" FOREIGN KEY ("officialUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingAssignment" ADD CONSTRAINT "OfficiatingAssignment_appointedByUserId_fkey" FOREIGN KEY ("appointedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_officiatingMatchId_fkey" FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_playerUserId_fkey" FOREIGN KEY ("playerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_incomingUserId_fkey" FOREIGN KEY ("incomingUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_foulEventId_fkey" FOREIGN KEY ("foulEventId") REFERENCES "OfficiatingEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariants the application also enforces, kept at the database boundary.
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_check" CHECK (
  "elapsedBeforePeriodSeconds" >= 0
  AND "stoppageSeconds" >= 0
  AND "announcedAddedMinutes" >= 0
  AND "revision" >= 0
  AND ("phase" IN ('FIRST_HALF', 'SECOND_HALF')) = ("periodStartedAt" IS NOT NULL)
  AND ("stoppageStartedAt" IS NULL OR "periodStartedAt" IS NOT NULL)
);

ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_check" CHECK (
  "revision" >= 1
  AND "periodNumber" IN (1, 2)
  AND "clockSeconds" >= 0
  AND ("kind" = 'CARD') = ("cardKind" IS NOT NULL)
  AND (("kind" = 'CARD') OR "foulEventId" IS NULL)
  AND (("kind" = 'SUB') OR "incomingUserId" IS NULL)
  AND "side" IS NOT NULL
);
