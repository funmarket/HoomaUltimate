-- CreateEnum
CREATE TYPE "TeamGameSide" AS ENUM ('HOME', 'AWAY');

-- CreateEnum
CREATE TYPE "TeamGameParticipantSource" AS ENUM ('TEAM_PLAYER', 'GUEST');

-- CreateTable
CREATE TABLE "TeamGameParticipant" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "side" "TeamGameSide" NOT NULL,
    "userId" TEXT NOT NULL,
    "teamPlayerId" TEXT,
    "source" "TeamGameParticipantSource" NOT NULL,
    "selectedByUserId" TEXT NOT NULL,
    "selectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "TeamGameParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamGameFormation" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "side" "TeamGameSide" NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "formation" TEXT NOT NULL,
    "matchFormat" "FootballFormat" NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamGameFormation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamGameFormationSlot" (
    "id" TEXT NOT NULL,
    "formationId" TEXT NOT NULL,
    "participantId" TEXT,
    "position" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "y" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "isStarter" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TeamGameFormationSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamGameFormationBench" (
    "id" TEXT NOT NULL,
    "formationId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "TeamGameFormationBench_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamGameParticipant_gameId_side_removedAt_idx" ON "TeamGameParticipant"("gameId", "side", "removedAt");

-- CreateIndex
CREATE INDEX "TeamGameParticipant_userId_gameId_idx" ON "TeamGameParticipant"("userId", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameParticipant_gameId_userId_key" ON "TeamGameParticipant"("gameId", "userId");

-- CreateIndex
CREATE INDEX "TeamGameFormation_gameId_side_isCurrent_idx" ON "TeamGameFormation"("gameId", "side", "isCurrent");

-- CreateIndex
CREATE INDEX "TeamGameFormation_gameId_side_published_updatedAt_idx" ON "TeamGameFormation"("gameId", "side", "published", "updatedAt");

-- CreateIndex
CREATE INDEX "TeamGameFormationSlot_formationId_sortOrder_idx" ON "TeamGameFormationSlot"("formationId", "sortOrder");

-- CreateIndex
CREATE INDEX "TeamGameFormationSlot_participantId_idx" ON "TeamGameFormationSlot"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameFormationBench_formationId_participantId_key" ON "TeamGameFormationBench"("formationId", "participantId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameFormationBench_formationId_sortOrder_key" ON "TeamGameFormationBench"("formationId", "sortOrder");

-- AddForeignKey
ALTER TABLE "TeamGameParticipant" ADD CONSTRAINT "TeamGameParticipant_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameParticipant" ADD CONSTRAINT "TeamGameParticipant_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameParticipant" ADD CONSTRAINT "TeamGameParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameParticipant" ADD CONSTRAINT "TeamGameParticipant_teamPlayerId_fkey" FOREIGN KEY ("teamPlayerId") REFERENCES "TeamPlayer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameParticipant" ADD CONSTRAINT "TeamGameParticipant_selectedByUserId_fkey" FOREIGN KEY ("selectedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormation" ADD CONSTRAINT "TeamGameFormation_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormation" ADD CONSTRAINT "TeamGameFormation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormation" ADD CONSTRAINT "TeamGameFormation_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormationSlot" ADD CONSTRAINT "TeamGameFormationSlot_formationId_fkey" FOREIGN KEY ("formationId") REFERENCES "TeamGameFormation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormationSlot" ADD CONSTRAINT "TeamGameFormationSlot_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "TeamGameParticipant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormationBench" ADD CONSTRAINT "TeamGameFormationBench_formationId_fkey" FOREIGN KEY ("formationId") REFERENCES "TeamGameFormation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameFormationBench" ADD CONSTRAINT "TeamGameFormationBench_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "TeamGameParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one editable (current) formation per game side.
CREATE UNIQUE INDEX "TeamGameFormation_one_current_per_side" ON "TeamGameFormation"("gameId", "side") WHERE "isCurrent";
