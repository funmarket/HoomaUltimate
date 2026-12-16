CREATE TYPE "OfficiatingStoppageReason" AS ENUM (
  'INJURY',
  'SUBSTITUTION',
  'DISCIPLINE',
  'TIME_WASTING',
  'OTHER'
);

ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "activeStoppageId" TEXT,
  ADD COLUMN "activeStoppageReason" "OfficiatingStoppageReason";

CREATE TABLE "OfficiatingStoppage" (
  "id" TEXT NOT NULL,
  "officiatingMatchId" TEXT NOT NULL,
  "periodNumber" INTEGER NOT NULL,
  "reason" "OfficiatingStoppageReason",
  "startedAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),
  "elapsedSeconds" INTEGER,
  "commandReceipts" JSONB NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT "OfficiatingStoppage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OfficiatingStoppage_officiatingMatchId_fkey"
    FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OfficiatingStoppage_elapsedSeconds_check"
    CHECK ("elapsedSeconds" IS NULL OR "elapsedSeconds" >= 0),
  CONSTRAINT "OfficiatingStoppage_periodNumber_check"
    CHECK ("periodNumber" BETWEEN 1 AND 4),
  CONSTRAINT "OfficiatingStoppage_commandReceipts_check"
    CHECK (jsonb_typeof("commandReceipts") = 'array'),
  CONSTRAINT "OfficiatingStoppage_closed_fields_check"
    CHECK (("endedAt" IS NULL AND "elapsedSeconds" IS NULL) OR
           ("endedAt" IS NOT NULL AND "elapsedSeconds" IS NOT NULL))
);

CREATE INDEX "OfficiatingStoppage_match_startedAt_idx"
  ON "OfficiatingStoppage"("officiatingMatchId", "startedAt");

-- Preserve a running stoppage across upgrade by assigning it a stable record identity.
WITH active AS (
  SELECT "id", gen_random_uuid()::text AS "stoppageId",
         CASE "phase"
           WHEN 'FIRST_HALF' THEN 1
           WHEN 'HALF_TIME' THEN 1
           WHEN 'SECOND_HALF' THEN 2
           WHEN 'ET_FIRST_HALF' THEN 3
           WHEN 'ET_HALF_TIME' THEN 3
           WHEN 'ET_SECOND_HALF' THEN 4
           ELSE 1
         END AS "periodNumber"
  FROM "OfficiatingMatch"
  WHERE "stoppageStartedAt" IS NOT NULL
)
INSERT INTO "OfficiatingStoppage" ("id", "officiatingMatchId", "periodNumber", "startedAt")
SELECT active."stoppageId", active."id", active."periodNumber", board."stoppageStartedAt"
FROM active
JOIN "OfficiatingMatch" board ON board."id" = active."id";

UPDATE "OfficiatingMatch" board
SET "activeStoppageId" = active."stoppageId"
FROM (
  SELECT "officiatingMatchId", "id" AS "stoppageId"
  FROM "OfficiatingStoppage"
  WHERE "endedAt" IS NULL
) active
WHERE board."id" = active."officiatingMatchId";
