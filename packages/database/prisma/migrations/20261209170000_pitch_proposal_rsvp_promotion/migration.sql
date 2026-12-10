ALTER TABLE "PitchBookingShareTarget" ADD COLUMN "promotedEntryId" TEXT;

CREATE TYPE "PitchProposalRsvpStatus" AS ENUM ('GOING', 'MAYBE', 'NOT_GOING');

CREATE TABLE "PitchShareTargetRsvp" (
    "id" TEXT NOT NULL,
    "shareTargetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "PitchProposalRsvpStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PitchShareTargetRsvp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PitchShareTargetRsvp_target_user_key" ON "PitchShareTargetRsvp"("shareTargetId", "userId");
CREATE INDEX "PitchShareTargetRsvp_userId_idx" ON "PitchShareTargetRsvp"("userId");

ALTER TABLE "PitchShareTargetRsvp" ADD CONSTRAINT "PitchShareTargetRsvp_shareTargetId_fkey" FOREIGN KEY ("shareTargetId") REFERENCES "PitchBookingShareTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PitchShareTargetRsvp" ADD CONSTRAINT "PitchShareTargetRsvp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
