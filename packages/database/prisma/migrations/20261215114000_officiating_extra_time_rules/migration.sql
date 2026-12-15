ALTER TABLE "Tournament" ADD COLUMN "extraTimeRules" JSONB;
ALTER TABLE "OfficiatingMatch" ADD COLUMN "extraTimeRules" JSONB;

ALTER TABLE "Tournament" ADD CONSTRAINT "Tournament_extra_time_knockout_check"
  CHECK ("extraTimeRules" IS NULL OR "competition" = 'KNOCKOUT');

ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_extra_time_snapshot_check"
  CHECK ("extraTimeRules" IS NULL OR ("kickedOffAt" IS NOT NULL AND "rulesRevision" IS NOT NULL AND "periodSeconds" IS NOT NULL));
