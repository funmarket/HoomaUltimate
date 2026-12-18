CREATE TYPE "OfficiatingHireStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

CREATE TABLE "OfficiatingHireRequest" (
  "id" TEXT NOT NULL,
  "requesterId" TEXT NOT NULL,
  "refereeId" TEXT NOT NULL,
  "commandKey" TEXT NOT NULL,
  "note" TEXT,
  "status" "OfficiatingHireStatus" NOT NULL DEFAULT 'PENDING',
  "fixtureId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OfficiatingHireRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OfficiatingHireRequest_distinct_accounts" CHECK ("requesterId" <> "refereeId"),
  CONSTRAINT "OfficiatingHireRequest_fixture_requires_acceptance"
    CHECK ("fixtureId" IS NULL OR "status" = 'ACCEPTED'),
  CONSTRAINT "OfficiatingHireRequest_requesterId_fkey"
    FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OfficiatingHireRequest_refereeId_fkey"
    FOREIGN KEY ("refereeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OfficiatingHireRequest_fixtureId_fkey"
    FOREIGN KEY ("fixtureId") REFERENCES "OfficiatingPrivateFixture"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OfficiatingHireRequest_fixtureId_key"
  ON "OfficiatingHireRequest"("fixtureId");
CREATE UNIQUE INDEX "OfficiatingHireRequest_requesterId_commandKey_key"
  ON "OfficiatingHireRequest"("requesterId", "commandKey");
CREATE UNIQUE INDEX "OfficiatingHireRequest_open_pair_key"
  ON "OfficiatingHireRequest"("requesterId", "refereeId")
  WHERE "status" IN ('PENDING', 'ACCEPTED') AND "fixtureId" IS NULL;
CREATE INDEX "OfficiatingHireRequest_requesterId_updatedAt_id_idx"
  ON "OfficiatingHireRequest"("requesterId", "updatedAt", "id");
CREATE INDEX "OfficiatingHireRequest_refereeId_updatedAt_id_idx"
  ON "OfficiatingHireRequest"("refereeId", "updatedAt", "id");
