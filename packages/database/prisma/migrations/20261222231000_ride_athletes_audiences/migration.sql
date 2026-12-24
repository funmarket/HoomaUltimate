CREATE TABLE "RideOfferAthletesAudience" (
  "rideOfferId" TEXT NOT NULL REFERENCES "RideOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "athletesCommunityId" TEXT NOT NULL REFERENCES "AthletesCommunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("rideOfferId", "athletesCommunityId")
);
CREATE INDEX "RideOfferAthletesAudience_athletesCommunityId_rideOfferId_idx"
ON "RideOfferAthletesAudience"("athletesCommunityId", "rideOfferId");

CREATE TABLE "RideRequestAthletesAudience" (
  "rideRequestId" TEXT NOT NULL REFERENCES "RideRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "athletesCommunityId" TEXT NOT NULL REFERENCES "AthletesCommunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("rideRequestId", "athletesCommunityId")
);
CREATE INDEX "RideRequestAthletesAudience_athletesCommunityId_rideRequestId_idx"
ON "RideRequestAthletesAudience"("athletesCommunityId", "rideRequestId");

