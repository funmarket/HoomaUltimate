-- Additive only: where each athlete says their live video is.
-- CreateEnum
CREATE TYPE "ArenaStreamProvider" AS ENUM ('YOUTUBE', 'TWITCH');

-- CreateTable
CREATE TABLE "ArenaChallengeStream" (
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "ArenaStreamProvider" NOT NULL,
    "ref" TEXT NOT NULL,
    "liveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArenaChallengeStream_pkey" PRIMARY KEY ("challengeId","userId")
);

-- CreateIndex
CREATE INDEX "ArenaChallengeStream_userId_idx" ON "ArenaChallengeStream"("userId");

-- AddForeignKey
ALTER TABLE "ArenaChallengeStream" ADD CONSTRAINT "ArenaChallengeStream_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "ArenaChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArenaChallengeStream" ADD CONSTRAINT "ArenaChallengeStream_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
