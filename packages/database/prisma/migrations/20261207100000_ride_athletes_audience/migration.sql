-- Ride request Athletes audience: additive enum value and a Ride-owned exact target table.
-- Existing HOOMA rows, scopes and RideRequestCommunityAudience rows are untouched. No backfill.

-- AlterEnum
ALTER TYPE "RideRequestAudienceScope" ADD VALUE 'ATHLETES_COMMUNITY';

-- CreateTable
CREATE TABLE "RideRequestAthletesCommunityAudience" (
    "rideRequestId" TEXT NOT NULL,
    "athletesCommunityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RideRequestAthletesCommunityAudience_pkey" PRIMARY KEY ("rideRequestId","athletesCommunityId")
);

-- CreateIndex
CREATE INDEX "RideRequestAthletesCommunityAudience_athletesCommunityId_ri_idx" ON "RideRequestAthletesCommunityAudience"("athletesCommunityId", "rideRequestId");

-- AddForeignKey
ALTER TABLE "RideRequestAthletesCommunityAudience" ADD CONSTRAINT "RideRequestAthletesCommunityAudience_rideRequestId_fkey" FOREIGN KEY ("rideRequestId") REFERENCES "RideRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideRequestAthletesCommunityAudience" ADD CONSTRAINT "RideRequestAthletesCommunityAudience_athletesCommunityId_fkey" FOREIGN KEY ("athletesCommunityId") REFERENCES "AthletesCommunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
