-- Keep legacy Offer snapshots unbound. There is no evidence of the registered vehicle used.
ALTER TABLE "RideDriverProfile" ADD COLUMN "registeredVehicleKey" TEXT;
UPDATE "RideDriverProfile" SET "registeredVehicleKey" = gen_random_uuid()::text;
ALTER TABLE "RideDriverProfile"
  ALTER COLUMN "registeredVehicleKey" SET DEFAULT (gen_random_uuid())::text,
  ALTER COLUMN "registeredVehicleKey" SET NOT NULL;
ALTER TABLE "RideOffer" ADD COLUMN "registeredVehicleKey" TEXT;

CREATE TYPE "RideDriverReportCategory" AS ENUM (
  'DANGEROUS_DRIVING',
  'HARASSMENT',
  'VEHICLE_MISMATCH',
  'OTHER'
);

CREATE TYPE "RideDriverReportStatus" AS ENUM ('SUBMITTED', 'REVIEWED');
CREATE TABLE "RideDriverDisplayPhoto" (
  "userId" TEXT NOT NULL,
  "slot" "RideDriverRegistrationSlot" NOT NULL,
  "mediaId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedByUserId" TEXT NOT NULL,
  CONSTRAINT "RideDriverDisplayPhoto_pkey" PRIMARY KEY ("userId", "slot"),
  CONSTRAINT "RideDriverDisplayPhoto_sizeBytes_check" CHECK ("sizeBytes" > 0),
  CONSTRAINT "RideDriverDisplayPhoto_slot_check" CHECK ("slot" <> 'PLATE')
);

CREATE UNIQUE INDEX "RideDriverDisplayPhoto_mediaId_key" ON "RideDriverDisplayPhoto"("mediaId");
CREATE UNIQUE INDEX "RideDriverDisplayPhoto_objectKey_key" ON "RideDriverDisplayPhoto"("objectKey");
CREATE INDEX "RideDriverDisplayPhoto_approvedByUserId_approvedAt_idx"
  ON "RideDriverDisplayPhoto"("approvedByUserId", "approvedAt");

ALTER TABLE "RideDriverDisplayPhoto"
  ADD CONSTRAINT "RideDriverDisplayPhoto_registrationPhoto_fkey"
  FOREIGN KEY ("userId", "slot") REFERENCES "RideDriverRegistrationPhoto"("userId", "slot")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RideDriverDisplayPhoto"
  ADD CONSTRAINT "RideDriverDisplayPhoto_approvedByUserId_fkey"
  FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RideDriverProfile"
  ADD COLUMN "displayPolicyVersion" VARCHAR(40),
  ADD COLUMN "displayPolicyAcceptedAt" TIMESTAMP(3);
ALTER TABLE "RideDriverProfile"
  ADD CONSTRAINT "RideDriverProfile_displayPolicy_check"
  CHECK (("displayPolicyVersion" IS NULL) = ("displayPolicyAcceptedAt" IS NULL));

CREATE TABLE "RideDriverReport" (
  "id" TEXT NOT NULL,
  "reporterUserId" TEXT NOT NULL,
  "driverUserId" TEXT NOT NULL,
  "rideParticipationId" TEXT,
  "participationAttemptNumber" INTEGER,
  "rideRequestDriverResponseId" TEXT,
  "category" "RideDriverReportCategory" NOT NULL,
  "description" VARCHAR(2000) NOT NULL,
  "status" "RideDriverReportStatus" NOT NULL DEFAULT 'SUBMITTED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedByUserId" TEXT,
  CONSTRAINT "RideDriverReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RideDriverReport_context_check" CHECK (
    ("rideParticipationId" IS NOT NULL AND "rideRequestDriverResponseId" IS NULL AND "participationAttemptNumber" IS NOT NULL AND "participationAttemptNumber" > 0)
    OR
    ("rideParticipationId" IS NULL AND "rideRequestDriverResponseId" IS NOT NULL AND "participationAttemptNumber" IS NULL)
  ),
  CONSTRAINT "RideDriverReport_review_check" CHECK (
    ("status" = 'SUBMITTED' AND "reviewedAt" IS NULL AND "reviewedByUserId" IS NULL)
    OR
    ("status" = 'REVIEWED' AND "reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL)
  )
);

CREATE INDEX "RideDriverReport_status_createdAt_id_idx"
  ON "RideDriverReport"("status", "createdAt" DESC, "id" DESC);
CREATE INDEX "RideDriverReport_driverUserId_createdAt_idx"
  ON "RideDriverReport"("driverUserId", "createdAt" DESC);
CREATE UNIQUE INDEX "RideDriverReport_offer_commitment_key"
  ON "RideDriverReport"("reporterUserId", "rideParticipationId", "participationAttemptNumber");
CREATE UNIQUE INDEX "RideDriverReport_request_commitment_key"
  ON "RideDriverReport"("reporterUserId", "rideRequestDriverResponseId");

ALTER TABLE "RideDriverReport"
  ADD CONSTRAINT "RideDriverReport_reporterUserId_fkey"
  FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RideDriverReport"
  ADD CONSTRAINT "RideDriverReport_driverUserId_fkey"
  FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RideDriverReport"
  ADD CONSTRAINT "RideDriverReport_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RideDriverReport"
  ADD CONSTRAINT "RideDriverReport_rideParticipationId_fkey"
  FOREIGN KEY ("rideParticipationId") REFERENCES "RideParticipation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RideDriverReport"
  ADD CONSTRAINT "RideDriverReport_rideRequestDriverResponseId_fkey"
  FOREIGN KEY ("rideRequestDriverResponseId") REFERENCES "RideRequestDriverResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
