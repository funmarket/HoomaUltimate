-- The Board owns pre-match preparation and keeps its frozen regulation configuration.
ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "preparation" JSONB,
  ADD COLUMN "regulationRules" JSONB,
  ADD COLUMN "halfTimeEndsAt" TIMESTAMP(3);
