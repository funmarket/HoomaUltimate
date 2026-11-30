CREATE TYPE "PitchWeekday" AS ENUM (
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY'
);

CREATE TYPE "PitchScheduleBlockReason" AS ENUM (
  'OWNER_BLOCK',
  'PHONE_RESERVATION',
  'MAINTENANCE',
  'PRIVATE_EVENT',
  'CLOSED'
);

CREATE TABLE "PitchResourceSchedule" (
  "id" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "weekday" "PitchWeekday" NOT NULL,
  "startMinute" INTEGER NOT NULL,
  "endMinute" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PitchResourceSchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PitchResourceSchedule_resourceId_fkey"
    FOREIGN KEY ("resourceId") REFERENCES "PitchResource"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PitchResourceSchedule_minute_range"
    CHECK (
      "startMinute" BETWEEN 0 AND 1439
      AND "endMinute" BETWEEN 1 AND 1440
      AND "endMinute" > "startMinute"
    )
);

CREATE INDEX "PitchResourceSchedule_resourceId_weekday_startMinute_idx"
  ON "PitchResourceSchedule"("resourceId", "weekday", "startMinute");

CREATE TABLE "PitchScheduleBlock" (
  "id" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "reason" "PitchScheduleBlockReason" NOT NULL,
  "note" VARCHAR(1000),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PitchScheduleBlock_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PitchScheduleBlock_resourceId_fkey"
    FOREIGN KEY ("resourceId") REFERENCES "PitchResource"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PitchScheduleBlock_positive_interval"
    CHECK ("endsAt" > "startsAt")
);

CREATE INDEX "PitchScheduleBlock_resourceId_cancelledAt_startsAt_endsAt_idx"
  ON "PitchScheduleBlock"("resourceId", "cancelledAt", "startsAt", "endsAt");
