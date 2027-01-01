CREATE TYPE "VenueOpenMatchShareTarget" AS ENUM ('COMMUNITY', 'ATHLETES');

CREATE TABLE "VenueOpenMatch" (
    "bookingId" TEXT NOT NULL,
    "spotLimit" INTEGER NOT NULL,
    "open" BOOLEAN NOT NULL DEFAULT true,
    "participantQuestions" JSONB NOT NULL,
    CONSTRAINT "VenueOpenMatch_pkey" PRIMARY KEY ("bookingId"),
    CONSTRAINT "VenueOpenMatch_spot_limit_check" CHECK ("spotLimit" BETWEEN 1 AND 499)
);
CREATE TABLE "VenueOpenMatchParticipant" (
    "bookingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "answers" JSONB NOT NULL,
    CONSTRAINT "VenueOpenMatchParticipant_pkey" PRIMARY KEY ("bookingId","userId")
);
CREATE TABLE "VenueOpenMatchShare" (
    "bookingId" TEXT NOT NULL,
    "targetType" "VenueOpenMatchShareTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueOpenMatchShare_pkey" PRIMARY KEY ("bookingId","targetType","targetId")
);
CREATE INDEX "VenueOpenMatch_open_idx" ON "VenueOpenMatch"("open");
CREATE INDEX "VenueOpenMatchParticipant_userId_leftAt_idx" ON "VenueOpenMatchParticipant"("userId","leftAt");
CREATE INDEX "VenueOpenMatchParticipant_bookingId_leftAt_idx" ON "VenueOpenMatchParticipant"("bookingId","leftAt");
CREATE INDEX "VenueOpenMatchShare_targetType_targetId_idx" ON "VenueOpenMatchShare"("targetType","targetId");
ALTER TABLE "VenueOpenMatch" ADD CONSTRAINT "VenueOpenMatch_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueOpenMatchParticipant" ADD CONSTRAINT "VenueOpenMatchParticipant_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueOpenMatch"("bookingId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueOpenMatchParticipant" ADD CONSTRAINT "VenueOpenMatchParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueOpenMatchShare" ADD CONSTRAINT "VenueOpenMatchShare_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueOpenMatch"("bookingId") ON DELETE RESTRICT ON UPDATE CASCADE;
