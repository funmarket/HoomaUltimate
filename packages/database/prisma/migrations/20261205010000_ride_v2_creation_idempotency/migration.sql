ALTER TABLE "RideOffer"
  ADD COLUMN "creationOperationId" TEXT,
  ADD COLUMN "creationPayloadHash" TEXT,
  ADD CONSTRAINT "RideOffer_creation_operation_pair_check" CHECK (
    ("creationOperationId" IS NULL) = ("creationPayloadHash" IS NULL)
    AND ("creationPayloadHash" IS NULL OR "creationPayloadHash" ~ '^[0-9a-f]{64}$')
  );

ALTER TABLE "RideRequest"
  ADD COLUMN "creationOperationId" TEXT,
  ADD COLUMN "creationPayloadHash" TEXT,
  ADD CONSTRAINT "RideRequest_creation_operation_pair_check" CHECK (
    ("creationOperationId" IS NULL) = ("creationPayloadHash" IS NULL)
    AND ("creationPayloadHash" IS NULL OR "creationPayloadHash" ~ '^[0-9a-f]{64}$')
  );

CREATE UNIQUE INDEX "RideOffer_driverUserId_creationOperationId_key"
  ON "RideOffer"("driverUserId", "creationOperationId");

CREATE UNIQUE INDEX "RideRequest_requesterUserId_creationOperationId_key"
  ON "RideRequest"("requesterUserId", "creationOperationId");
