-- CreateTable
CREATE TABLE "TeamGameCheckIn" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,

    CONSTRAINT "TeamGameCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameCheckIn_gameId_userId_key" ON "TeamGameCheckIn"("gameId", "userId");

-- CreateIndex
CREATE INDEX "TeamGameCheckIn_gameId_checkedInAt_idx" ON "TeamGameCheckIn"("gameId", "checkedInAt");

-- AddForeignKey
ALTER TABLE "TeamGameCheckIn" ADD CONSTRAINT "TeamGameCheckIn_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameCheckIn" ADD CONSTRAINT "TeamGameCheckIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
