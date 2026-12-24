-- Verified numbers and the choices to show them. Additive: new tables, a defaulted column and two
-- nullable columns. Older API versions keep working.
CREATE TABLE "UserPhone" (
  "userId" TEXT NOT NULL,
  "e164" VARCHAR(16) NOT NULL,
  "verifiedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserPhone_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "UserPhone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UserPhone_e164_key" ON "UserPhone"("e164");

CREATE TABLE "UserPhoneChallenge" (
  "userId" TEXT NOT NULL,
  "codeHash" CHAR(64) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserPhoneChallenge_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "UserPhoneChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UserPhoneChallenge_codeHash_key" ON "UserPhoneChallenge"("codeHash");

ALTER TABLE "RideOffer" ADD COLUMN "showPhone" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RideParticipation" ADD COLUMN "passengerPhoneSharedAt" TIMESTAMP(3);
ALTER TABLE "RideRequestDriverResponse" ADD COLUMN "passengerPhoneSharedAt" TIMESTAMP(3);
