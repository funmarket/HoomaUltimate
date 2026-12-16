ALTER TABLE "OfficiatingMatch" DROP CONSTRAINT "OfficiatingMatch_check";

ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_check" CHECK (
  "elapsedBeforePeriodSeconds" >= 0
  AND "firstHalfStoppageSeconds" >= 0
  AND "secondHalfStoppageSeconds" >= 0
  AND "announcedAddedMinutes" >= 0
  AND "revision" >= 0
  AND (
    ("phase" IN ('FIRST_HALF', 'SECOND_HALF') AND "pausedAt" IS NULL AND "timedOutAt" IS NULL)
    = ("periodStartedAt" IS NOT NULL)
  )
  AND ("stoppageStartedAt" IS NULL OR "periodStartedAt" IS NOT NULL)
  AND (("pausedAt" IS NULL) = ("remainingOperationalMs" IS NULL))
  AND ("remainingOperationalMs" IS NULL OR "remainingOperationalMs" >= 0)
  AND ("timedOutAt" IS NULL OR "operationalDeadlineAt" IS NULL)
);
