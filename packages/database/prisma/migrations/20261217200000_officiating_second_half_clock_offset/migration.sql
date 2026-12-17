-- Capture first-half playing time at the explicit second-half restart.
-- Historic boards deliberately keep NULL rather than guessing their first-half duration.
ALTER TABLE "OfficiatingMatch" ADD COLUMN "regulationSecondHalfOffsetSeconds" INTEGER;
