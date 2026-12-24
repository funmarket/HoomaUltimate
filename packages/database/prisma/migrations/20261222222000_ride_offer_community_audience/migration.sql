CREATE TABLE "RideOfferCommunityAudience" (
    "rideOfferId" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    CONSTRAINT "RideOfferCommunityAudience_pkey" PRIMARY KEY ("rideOfferId", "communityId"),
    CONSTRAINT "RideOfferCommunityAudience_rideOfferId_fkey" FOREIGN KEY ("rideOfferId") REFERENCES "RideOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RideOfferCommunityAudience_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RideOfferCommunityAudience_communityId_rideOfferId_idx"
ON "RideOfferCommunityAudience"("communityId", "rideOfferId");
