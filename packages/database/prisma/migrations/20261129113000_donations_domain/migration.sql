CREATE TYPE "DonationItemCondition" AS ENUM ('NEW', 'LIKE_NEW', 'GOOD', 'FAIR');
CREATE TYPE "DonationOfferStatus" AS ENUM ('OPEN', 'FULFILLED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "DonationClaimStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'FULFILLED');
CREATE TYPE "DonationImageSource" AS ENUM ('UPLOAD', 'EXTERNAL_URL');

CREATE TABLE "DonationOffer" (
  "id" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "publisherCommunityId" TEXT,
  "publisherTeamId" TEXT,
  "publisherAthletesCommunityId" TEXT,
  "audienceScope" "HelpAudienceScope" NOT NULL,
  "audienceCommunityId" TEXT,
  "audienceAthletesCommunityId" TEXT,
  "donationType" "HelpRequestType" NOT NULL,
  "sport" "AthletesSport",
  "subcategoryId" TEXT NOT NULL,
  "needId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "quantityOffered" INTEGER NOT NULL,
  "sizeLabel" TEXT,
  "condition" "DonationItemCondition" NOT NULL,
  "placeId" TEXT,
  "city" TEXT,
  "houma" TEXT,
  "fullAddress" TEXT,
  "locationNote" TEXT,
  "expiresAt" TIMESTAMP(3),
  "status" "DonationOfferStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DonationOffer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DonationOffer_positive_quantity" CHECK ("quantityOffered" BETWEEN 1 AND 1000),
  CONSTRAINT "DonationOffer_one_publisher" CHECK (num_nonnulls("publisherCommunityId", "publisherTeamId", "publisherAthletesCommunityId") <= 1),
  CONSTRAINT "DonationOffer_audience_shape" CHECK (("audienceScope" = 'PUBLIC' AND "audienceCommunityId" IS NULL AND "audienceAthletesCommunityId" IS NULL) OR ("audienceScope" = 'HOOMA_COMMUNITY' AND "audienceCommunityId" IS NOT NULL AND "audienceAthletesCommunityId" IS NULL) OR ("audienceScope" = 'ATHLETES_COMMUNITY' AND "audienceAthletesCommunityId" IS NOT NULL AND "audienceCommunityId" IS NULL)),
  CONSTRAINT "DonationOffer_type_sport_shape" CHECK (("donationType" = 'SPORT' AND "sport" IS NOT NULL) OR ("donationType" = 'COMMUNITY' AND "sport" IS NULL))
);
CREATE INDEX "DonationOffer_status_createdAt_id_idx" ON "DonationOffer"("status", "createdAt", "id");
CREATE INDEX "DonationOffer_audienceScope_status_createdAt_idx" ON "DonationOffer"("audienceScope", "status", "createdAt");
CREATE INDEX "DonationOffer_audienceCommunityId_status_createdAt_idx" ON "DonationOffer"("audienceCommunityId", "status", "createdAt");
CREATE INDEX "DonationOffer_audienceAthletesCommunityId_status_createdAt_idx" ON "DonationOffer"("audienceAthletesCommunityId", "status", "createdAt");
CREATE INDEX "DonationOffer_createdByUserId_status_createdAt_idx" ON "DonationOffer"("createdByUserId", "status", "createdAt");
CREATE INDEX "DonationOffer_expiresAt_status_idx" ON "DonationOffer"("expiresAt", "status");
CREATE INDEX "DonationOffer_donationType_sport_status_createdAt_idx" ON "DonationOffer"("donationType", "sport", "status", "createdAt");
CREATE INDEX "DonationOffer_subcategoryId_status_createdAt_idx" ON "DonationOffer"("subcategoryId", "status", "createdAt");
CREATE INDEX "DonationOffer_needId_status_createdAt_idx" ON "DonationOffer"("needId", "status", "createdAt");
CREATE INDEX "DonationOffer_city_houma_status_idx" ON "DonationOffer"("city", "houma", "status");
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_publisherCommunityId_fkey" FOREIGN KEY ("publisherCommunityId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_publisherTeamId_fkey" FOREIGN KEY ("publisherTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_publisherAthletesCommunityId_fkey" FOREIGN KEY ("publisherAthletesCommunityId") REFERENCES "AthletesCommunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_audienceCommunityId_fkey" FOREIGN KEY ("audienceCommunityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_audienceAthletesCommunityId_fkey" FOREIGN KEY ("audienceAthletesCommunityId") REFERENCES "AthletesCommunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_subcategoryId_donationType_fkey" FOREIGN KEY ("subcategoryId", "donationType") REFERENCES "HelpTaxonomySubcategory"("id", "requestType") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DonationOffer" ADD CONSTRAINT "DonationOffer_needId_subcategoryId_fkey" FOREIGN KEY ("needId", "subcategoryId") REFERENCES "HelpTaxonomyNeed"("id", "subcategoryId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "DonationClaim" (
  "id" TEXT NOT NULL,
  "donationOfferId" TEXT NOT NULL,
  "claimantUserId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "message" TEXT NOT NULL,
  "status" "DonationClaimStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "declinedAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "fulfilledAt" TIMESTAMP(3),
  CONSTRAINT "DonationClaim_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DonationClaim_positive_quantity" CHECK ("quantity" BETWEEN 1 AND 1000)
);
CREATE UNIQUE INDEX "DonationClaim_donationOfferId_claimantUserId_key" ON "DonationClaim"("donationOfferId", "claimantUserId");
CREATE INDEX "DonationClaim_donationOfferId_status_createdAt_idx" ON "DonationClaim"("donationOfferId", "status", "createdAt");
CREATE INDEX "DonationClaim_claimantUserId_status_createdAt_idx" ON "DonationClaim"("claimantUserId", "status", "createdAt");
ALTER TABLE "DonationClaim" ADD CONSTRAINT "DonationClaim_donationOfferId_fkey" FOREIGN KEY ("donationOfferId") REFERENCES "DonationOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DonationClaim" ADD CONSTRAINT "DonationClaim_claimantUserId_fkey" FOREIGN KEY ("claimantUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "DonationImage" (
  "id" TEXT NOT NULL,
  "donationOfferId" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL,
  "source" "DonationImageSource" NOT NULL,
  "objectKey" TEXT,
  "externalUrl" TEXT,
  "contentType" TEXT,
  "sizeBytes" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DonationImage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DonationImage_sort_order_range" CHECK ("sortOrder" BETWEEN 0 AND 3),
  CONSTRAINT "DonationImage_source_shape" CHECK (("source" = 'UPLOAD' AND "objectKey" IS NOT NULL AND "externalUrl" IS NULL) OR ("source" = 'EXTERNAL_URL' AND "objectKey" IS NULL AND "externalUrl" IS NOT NULL))
);
CREATE UNIQUE INDEX "DonationImage_objectKey_key" ON "DonationImage"("objectKey");
ALTER TABLE "DonationImage" ADD CONSTRAINT "DonationImage_donationOfferId_sortOrder_key" UNIQUE ("donationOfferId", "sortOrder") DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX "DonationImage_donationOfferId_sortOrder_idx" ON "DonationImage"("donationOfferId", "sortOrder");
CREATE INDEX "DonationImage_createdAt_idx" ON "DonationImage"("createdAt");
ALTER TABLE "DonationImage" ADD CONSTRAINT "DonationImage_donationOfferId_fkey" FOREIGN KEY ("donationOfferId") REFERENCES "DonationOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
