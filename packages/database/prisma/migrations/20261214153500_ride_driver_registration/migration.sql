ALTER TABLE "RideDriverProfile"
  ADD COLUMN "registrationCountry" VARCHAR(2),
  ADD COLUMN "registrationPlate" VARCHAR(32),
  ADD COLUMN "safetyAgreementVersion" VARCHAR(40),
  ADD COLUMN "safetyAcceptedAt" TIMESTAMP(3),
  ADD CONSTRAINT "RideDriverProfile_safety_pair_check" CHECK (
    ("safetyAgreementVersion" IS NULL) = ("safetyAcceptedAt" IS NULL)
  );

CREATE TYPE "RideDriverRegistrationSlot" AS ENUM ('FRONT', 'REAR', 'LEFT', 'RIGHT', 'PLATE', 'FACE');
CREATE TABLE "RideDriverRegistrationPhoto" (
  "userId" TEXT NOT NULL,
  "slot" "RideDriverRegistrationSlot" NOT NULL,
  "mediaId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL CHECK ("sizeBytes" > 0),
  CONSTRAINT "RideDriverRegistrationPhoto_pkey" PRIMARY KEY ("userId", "slot"),
  CONSTRAINT "RideDriverRegistrationPhoto_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "RideDriverProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RideDriverRegistrationPhoto_mediaId_key" ON "RideDriverRegistrationPhoto"("mediaId");
CREATE UNIQUE INDEX "RideDriverRegistrationPhoto_objectKey_key" ON "RideDriverRegistrationPhoto"("objectKey");
