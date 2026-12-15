ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "extraTimeStartedAt" TIMESTAMP(3),
  ADD COLUMN "extraTimePeriodStartSeconds" INTEGER,
  ADD COLUMN "extraTimeFirstHalfStoppageSeconds" INTEGER NOT NULL DEFAULT 0 CHECK ("extraTimeFirstHalfStoppageSeconds" >= 0),
  ADD COLUMN "extraTimeSecondHalfStoppageSeconds" INTEGER NOT NULL DEFAULT 0 CHECK ("extraTimeSecondHalfStoppageSeconds" >= 0),
  ADD COLUMN "extraTimeHalfTimeEndsAt" TIMESTAMP(3),
  ADD COLUMN "goldenGoalEventId" TEXT,
  ADD COLUMN "goldenGoalRemainingMs" INTEGER,
  ADD CONSTRAINT "OfficiatingMatch_golden_goal_recovery_check"
    CHECK (("goldenGoalEventId" IS NULL) = ("goldenGoalRemainingMs" IS NULL) AND COALESCE("goldenGoalRemainingMs", 0) >= 0);

ALTER TABLE "OfficiatingEvent"
  ADD COLUMN "voidGoal" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "OfficiatingEvent_void_goal_check"
    CHECK (NOT "voidGoal" OR ("kind" = 'GOAL' AND "correctsEventId" IS NOT NULL));

ALTER TABLE "OfficiatingMatch" DROP CONSTRAINT "OfficiatingMatch_check";

ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_check" CHECK (
  "elapsedBeforePeriodSeconds" >= 0
  AND "firstHalfStoppageSeconds" >= 0
  AND "secondHalfStoppageSeconds" >= 0
  AND "announcedAddedMinutes" >= 0
  AND "revision" >= 0
  AND (
    ("phase" IN ('FIRST_HALF', 'SECOND_HALF', 'ET_FIRST_HALF', 'ET_SECOND_HALF') AND "pausedAt" IS NULL AND "timedOutAt" IS NULL)
    = ("periodStartedAt" IS NOT NULL)
  )
  AND ("stoppageStartedAt" IS NULL OR "periodStartedAt" IS NOT NULL)
  AND (("pausedAt" IS NULL) = ("remainingOperationalMs" IS NULL))
  AND ("remainingOperationalMs" IS NULL OR "remainingOperationalMs" >= 0)
  AND ("timedOutAt" IS NULL OR "operationalDeadlineAt" IS NULL)
);

ALTER TABLE "OfficiatingEvent" DROP CONSTRAINT "OfficiatingEvent_check";
ALTER TABLE "OfficiatingEvent" ADD CONSTRAINT "OfficiatingEvent_check" CHECK (
  "revision" >= 1
  AND "periodNumber" IN (1, 2, 3, 4)
  AND "clockSeconds" >= 0
  AND ("kind" = 'CARD') = ("cardKind" IS NOT NULL)
  AND (("kind" = 'CARD') OR "foulEventId" IS NULL)
  AND (("kind" = 'SUB') OR "incomingUserId" IS NULL)
  AND "side" IS NOT NULL
);
