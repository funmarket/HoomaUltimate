ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "operationalDeadlineAt" TIMESTAMP(3),
  ADD COLUMN "pausedAt" TIMESTAMP(3),
  ADD COLUMN "remainingOperationalMs" INTEGER,
  ADD COLUMN "timedOutAt" TIMESTAMP(3);

UPDATE "OfficiatingMatch"
SET "operationalDeadlineAt" = "kickedOffAt" + INTERVAL '180 minutes'
WHERE "kickedOffAt" IS NOT NULL AND "phase" <> 'FULL_TIME';

CREATE INDEX "OfficiatingMatch_operationalDeadlineAt_idx"
  ON "OfficiatingMatch"("operationalDeadlineAt");
