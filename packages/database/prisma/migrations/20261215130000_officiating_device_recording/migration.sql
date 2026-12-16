CREATE TYPE "OfficiatingDeviceState" AS ENUM (
  'DIRTY_UNCONFIRMED',
  'SYNCED',
  'CLOSED',
  'OVERRIDDEN'
);

ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "lastShootoutActivityAt" TIMESTAMP(3),
  ADD COLUMN "shootoutInterruptedAt" TIMESTAMP(3);

CREATE TABLE "OfficiatingDeviceRecording" (
  "id" TEXT NOT NULL,
  "officiatingMatchId" TEXT NOT NULL,
  "officialUserId" TEXT NOT NULL,
  "tokenDigest" TEXT NOT NULL,
  "state" "OfficiatingDeviceState" NOT NULL DEFAULT 'DIRTY_UNCONFIRMED',
  "clientClockAnchor" TIMESTAMP(3) NOT NULL,
  "serverClockAnchor" TIMESTAMP(3) NOT NULL,
  "lastDeviceRecordedAt" TIMESTAMP(3),
  "lastAcceptedSequence" INTEGER NOT NULL DEFAULT 0,
  "lastAcknowledgedSequence" INTEGER NOT NULL DEFAULT 0,
  "lastCommandBoardRevision" INTEGER NOT NULL DEFAULT 0,
  "closedAt" TIMESTAMP(3),
  "closureSequence" INTEGER,
  "closureBoardRevision" INTEGER,
  "overrideAt" TIMESTAMP(3),
  "overrideByUserId" TEXT,
  "overrideReason" TEXT,
  "lastShootoutActivityAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OfficiatingDeviceRecording_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OfficiatingDeviceRecording_sequence_check"
    CHECK ("lastAcknowledgedSequence" <= "lastAcceptedSequence" AND "lastAcceptedSequence" >= 0),
  CONSTRAINT "OfficiatingDeviceRecording_closure_check"
    CHECK (("closedAt" IS NULL) = ("closureSequence" IS NULL) AND ("closedAt" IS NULL) = ("closureBoardRevision" IS NULL))
);

CREATE TABLE "OfficiatingDeviceCommandReceipt" (
  "id" TEXT NOT NULL,
  "recordingId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "payloadDigest" TEXT NOT NULL,
  "commandKind" TEXT NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL,
  "boardRevision" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OfficiatingDeviceCommandReceipt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OfficiatingDeviceCommandReceipt_sequence_check" CHECK ("sequence" > 0),
  CONSTRAINT "OfficiatingDeviceCommandReceipt_digest_check" CHECK ("payloadDigest" ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX "OfficiatingDeviceRecording_tokenDigest_key" ON "OfficiatingDeviceRecording"("tokenDigest");
CREATE INDEX "OfficiatingDeviceRecording_officiatingMatchId_state_createdAt_idx"
  ON "OfficiatingDeviceRecording"("officiatingMatchId", "state", "createdAt");
CREATE UNIQUE INDEX "OfficiatingDeviceCommandReceipt_recordingId_sequence_key"
  ON "OfficiatingDeviceCommandReceipt"("recordingId", "sequence");
CREATE UNIQUE INDEX "OfficiatingDeviceCommandReceipt_recordingId_idempotencyKey_key"
  ON "OfficiatingDeviceCommandReceipt"("recordingId", "idempotencyKey");
CREATE INDEX "OfficiatingDeviceCommandReceipt_recordingId_boardRevision_idx"
  ON "OfficiatingDeviceCommandReceipt"("recordingId", "boardRevision");

ALTER TABLE "OfficiatingDeviceRecording"
  ADD CONSTRAINT "OfficiatingDeviceRecording_officiatingMatchId_fkey"
  FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingDeviceRecording_officialUserId_fkey"
  FOREIGN KEY ("officialUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingDeviceRecording_overrideByUserId_fkey"
  FOREIGN KEY ("overrideByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OfficiatingDeviceCommandReceipt"
  ADD CONSTRAINT "OfficiatingDeviceCommandReceipt_recordingId_fkey"
  FOREIGN KEY ("recordingId") REFERENCES "OfficiatingDeviceRecording"("id") ON DELETE CASCADE ON UPDATE CASCADE;
