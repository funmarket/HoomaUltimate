CREATE TYPE "FundraiserCategory" AS ENUM ('EQUIPMENT_GEAR', 'INFRASTRUCTURE', 'EVENTS', 'TRAVEL', 'OTHER');
CREATE TYPE "FundraiserStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "FundraiserCurrency" AS ENUM ('TND', 'EUR', 'USD');
CREATE TYPE "FundraiserContributionMethod" AS ENUM ('CASH', 'CRYPTO');
CREATE TYPE "FundraiserContributionStatus" AS ENUM ('PENDING', 'CONFIRMED', 'VOIDED');
CREATE TYPE "FundraiserContributionEventType" AS ENUM ('CREATED', 'CONFIRMED', 'VOIDED');
CREATE TYPE "FundraiserSupporterVisibility" AS ENUM ('PUBLIC', 'ANONYMOUS');

CREATE TABLE "Fundraiser" (
  "id" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "publisherCommunityId" TEXT,
  "publisherTeamId" TEXT,
  "publisherAthletesCommunityId" TEXT,
  "audienceScope" "HelpAudienceScope" NOT NULL,
  "audienceCommunityId" TEXT,
  "audienceAthletesCommunityId" TEXT,
  "category" "FundraiserCategory" NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "goalAmountMinor" INTEGER NOT NULL,
  "currency" "FundraiserCurrency" NOT NULL,
  "status" "FundraiserStatus" NOT NULL DEFAULT 'ACTIVE',
  "deadline" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Fundraiser_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Fundraiser_goal_positive" CHECK ("goalAmountMinor" > 0),
  CONSTRAINT "Fundraiser_one_publisher" CHECK (("publisherCommunityId" IS NOT NULL)::int + ("publisherTeamId" IS NOT NULL)::int + ("publisherAthletesCommunityId" IS NOT NULL)::int <= 1),
  CONSTRAINT "Fundraiser_audience_shape" CHECK (
    ("audienceScope" = 'PUBLIC' AND "audienceCommunityId" IS NULL AND "audienceAthletesCommunityId" IS NULL) OR
    ("audienceScope" = 'HOOMA_COMMUNITY' AND "audienceCommunityId" IS NOT NULL AND "audienceAthletesCommunityId" IS NULL) OR
    ("audienceScope" = 'ATHLETES_COMMUNITY' AND "audienceCommunityId" IS NULL AND "audienceAthletesCommunityId" IS NOT NULL)
  )
);

CREATE TABLE "FundraiserCryptoDestination" (
  "id" TEXT NOT NULL,
  "fundraiserId" TEXT NOT NULL,
  "network" TEXT NOT NULL,
  "tokenCode" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "memo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FundraiserCryptoDestination_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FundraiserCryptoDestination_network_length" CHECK (char_length("network") BETWEEN 2 AND 60),
  CONSTRAINT "FundraiserCryptoDestination_token_length" CHECK (char_length("tokenCode") BETWEEN 2 AND 20),
  CONSTRAINT "FundraiserCryptoDestination_address_length" CHECK (char_length("address") BETWEEN 8 AND 180),
  CONSTRAINT "FundraiserCryptoDestination_memo_length" CHECK ("memo" IS NULL OR char_length("memo") BETWEEN 1 AND 120)
);

CREATE TABLE "FundraiserContribution" (
  "id" TEXT NOT NULL,
  "fundraiserId" TEXT NOT NULL,
  "supporterUserId" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "currency" "FundraiserCurrency" NOT NULL,
  "method" "FundraiserContributionMethod" NOT NULL,
  "status" "FundraiserContributionStatus" NOT NULL DEFAULT 'PENDING',
  "visibility" "FundraiserSupporterVisibility" NOT NULL DEFAULT 'ANONYMOUS',
  "idempotencyKey" TEXT NOT NULL,
  "cryptoReference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "voidedAt" TIMESTAMP(3),
  CONSTRAINT "FundraiserContribution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FundraiserContribution_amount_positive" CHECK ("amountMinor" > 0),
  CONSTRAINT "FundraiserContribution_key_nonempty" CHECK (char_length("idempotencyKey") BETWEEN 8 AND 120),
  CONSTRAINT "FundraiserContribution_crypto_reference_length" CHECK ("cryptoReference" IS NULL OR char_length("cryptoReference") BETWEEN 1 AND 180),
  CONSTRAINT "FundraiserContribution_cash_no_crypto_reference" CHECK ("method" <> 'CASH' OR "cryptoReference" IS NULL),
  CONSTRAINT "FundraiserContribution_status_timestamps" CHECK (
    ("status" = 'PENDING' AND "confirmedAt" IS NULL AND "voidedAt" IS NULL) OR
    ("status" = 'CONFIRMED' AND "confirmedAt" IS NOT NULL AND "voidedAt" IS NULL) OR
    ("status" = 'VOIDED' AND "voidedAt" IS NOT NULL)
  )
);

CREATE TABLE "FundraiserContributionEvent" (
  "id" TEXT NOT NULL,
  "contributionId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "eventType" "FundraiserContributionEventType" NOT NULL,
  "fromStatus" "FundraiserContributionStatus",
  "toStatus" "FundraiserContributionStatus" NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FundraiserContributionEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FundraiserContributionEvent_reason_length" CHECK ("reason" IS NULL OR char_length("reason") BETWEEN 3 AND 500),
  CONSTRAINT "FundraiserContributionEvent_transition" CHECK (
    ("eventType" = 'CREATED' AND "fromStatus" IS NULL AND "toStatus" = 'PENDING' AND "reason" IS NULL) OR
    ("eventType" = 'CONFIRMED' AND "fromStatus" = 'PENDING' AND "toStatus" = 'CONFIRMED' AND "reason" IS NOT NULL) OR
    ("eventType" = 'VOIDED' AND "fromStatus" IN ('PENDING', 'CONFIRMED') AND "toStatus" = 'VOIDED' AND "reason" IS NOT NULL)
  )
);

CREATE TABLE "FundraiserUpdate" (
  "id" TEXT NOT NULL,
  "fundraiserId" TEXT NOT NULL,
  "authorUserId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FundraiserUpdate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FundraiserUpdate_title_length" CHECK (char_length("title") BETWEEN 3 AND 120),
  CONSTRAINT "FundraiserUpdate_body_length" CHECK (char_length("body") BETWEEN 10 AND 3000)
);

CREATE TABLE "FundraiserMedia" (
  "id" TEXT NOT NULL,
  "fundraiserId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FundraiserMedia_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FundraiserMedia_size_positive" CHECK ("sizeBytes" > 0)
);

CREATE UNIQUE INDEX "FundraiserCryptoDestination_fundraiserId_key" ON "FundraiserCryptoDestination"("fundraiserId");
CREATE UNIQUE INDEX "FundraiserContribution_idempotency_key" ON "FundraiserContribution"("fundraiserId", "supporterUserId", "idempotencyKey");
CREATE INDEX "Fundraiser_status_createdAt_id_idx" ON "Fundraiser"("status", "createdAt", "id");
CREATE INDEX "Fundraiser_audienceScope_status_createdAt_idx" ON "Fundraiser"("audienceScope", "status", "createdAt");
CREATE INDEX "Fundraiser_audienceCommunityId_status_createdAt_idx" ON "Fundraiser"("audienceCommunityId", "status", "createdAt");
CREATE INDEX "Fundraiser_audienceAthletesCommunityId_status_createdAt_idx" ON "Fundraiser"("audienceAthletesCommunityId", "status", "createdAt");
CREATE INDEX "Fundraiser_createdByUserId_status_createdAt_idx" ON "Fundraiser"("createdByUserId", "status", "createdAt");
CREATE INDEX "Fundraiser_category_status_createdAt_idx" ON "Fundraiser"("category", "status", "createdAt");
CREATE INDEX "Fundraiser_deadline_status_idx" ON "Fundraiser"("deadline", "status");
CREATE INDEX "FundraiserContribution_fundraiserId_status_createdAt_idx" ON "FundraiserContribution"("fundraiserId", "status", "createdAt");
CREATE INDEX "FundraiserContribution_supporterUserId_status_createdAt_idx" ON "FundraiserContribution"("supporterUserId", "status", "createdAt");
CREATE INDEX "FundraiserContributionEvent_contributionId_createdAt_id_idx" ON "FundraiserContributionEvent"("contributionId", "createdAt", "id");
CREATE INDEX "FundraiserContributionEvent_actorUserId_createdAt_idx" ON "FundraiserContributionEvent"("actorUserId", "createdAt");
CREATE INDEX "FundraiserUpdate_fundraiserId_createdAt_id_idx" ON "FundraiserUpdate"("fundraiserId", "createdAt", "id");

CREATE UNIQUE INDEX "FundraiserMedia_fundraiserId_key" ON "FundraiserMedia"("fundraiserId");
CREATE UNIQUE INDEX "FundraiserMedia_objectKey_key" ON "FundraiserMedia"("objectKey");

ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_publisherCommunityId_fkey" FOREIGN KEY ("publisherCommunityId") REFERENCES "Community"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_publisherTeamId_fkey" FOREIGN KEY ("publisherTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_publisherAthletesCommunityId_fkey" FOREIGN KEY ("publisherAthletesCommunityId") REFERENCES "AthletesCommunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_audienceCommunityId_fkey" FOREIGN KEY ("audienceCommunityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Fundraiser" ADD CONSTRAINT "Fundraiser_audienceAthletesCommunityId_fkey" FOREIGN KEY ("audienceAthletesCommunityId") REFERENCES "AthletesCommunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FundraiserCryptoDestination" ADD CONSTRAINT "FundraiserCryptoDestination_fundraiserId_fkey" FOREIGN KEY ("fundraiserId") REFERENCES "Fundraiser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FundraiserContribution" ADD CONSTRAINT "FundraiserContribution_fundraiserId_fkey" FOREIGN KEY ("fundraiserId") REFERENCES "Fundraiser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundraiserContribution" ADD CONSTRAINT "FundraiserContribution_supporterUserId_fkey" FOREIGN KEY ("supporterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundraiserContributionEvent" ADD CONSTRAINT "FundraiserContributionEvent_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "FundraiserContribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundraiserContributionEvent" ADD CONSTRAINT "FundraiserContributionEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundraiserUpdate" ADD CONSTRAINT "FundraiserUpdate_fundraiserId_fkey" FOREIGN KEY ("fundraiserId") REFERENCES "Fundraiser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FundraiserUpdate" ADD CONSTRAINT "FundraiserUpdate_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundraiserMedia" ADD CONSTRAINT "FundraiserMedia_fundraiserId_fkey" FOREIGN KEY ("fundraiserId") REFERENCES "Fundraiser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
