-- Additive only: two new tables. Nothing that exists changes.
-- CreateEnum
CREATE TYPE "ArenaAthleteLevel" AS ENUM ('BEGINNER', 'RECREATIONAL', 'COMPETITIVE', 'PROFESSIONAL');

-- CreateTable
CREATE TABLE "ArenaAthletePassport" (
    "userId" TEXT NOT NULL,
    "city" TEXT,
    "openToOpportunities" BOOLEAN NOT NULL DEFAULT false,
    "club" TEXT,
    "level" "ArenaAthleteLevel",
    "disciplines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bestResult" TEXT,
    "personalBests" JSONB NOT NULL DEFAULT '[]',
    "hobbies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hero" TEXT,
    "story" TEXT,
    "birthDate" DATE,
    "heightCm" INTEGER,
    "weightKg" INTEGER,
    "showAge" BOOLEAN NOT NULL DEFAULT false,
    "showMeasurements" BOOLEAN NOT NULL DEFAULT false,
    "photoMediaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArenaAthletePassport_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ArenaPassportHighlight" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "coverMediaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaPassportHighlight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArenaAthletePassport_photoMediaId_key" ON "ArenaAthletePassport"("photoMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "ArenaPassportHighlight_coverMediaId_key" ON "ArenaPassportHighlight"("coverMediaId");

-- CreateIndex
CREATE INDEX "ArenaPassportHighlight_userId_createdAt_idx" ON "ArenaPassportHighlight"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ArenaAthletePassport" ADD CONSTRAINT "ArenaAthletePassport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArenaPassportHighlight" ADD CONSTRAINT "ArenaPassportHighlight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ArenaAthletePassport"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

