BEGIN;
LOCK TABLE "WhistleMetadata" IN SHARE ROW EXCLUSIVE MODE;
-- Persist only quota accounting, never Whistle bodies. Existing message expiries stay immutable.
CREATE TABLE "WhistleQuota" (
  "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "timeZone" TEXT NOT NULL,
  "used" INTEGER NOT NULL DEFAULT 0 CHECK ("used" >= 0),
  "resetsAt" TIMESTAMP(3) NOT NULL
);
-- Carry the currently enforced usage forward exactly once; subsequent device-zone adoption
-- retains it until a boundary that is no earlier than the established reset.
INSERT INTO "WhistleQuota" ("userId", "timeZone", "used", "resetsAt")
SELECT "authorUserId", 'UTC', COUNT(*)::integer,
  date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 day'
FROM "WhistleMetadata"
WHERE "createdAt" >= date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
GROUP BY "authorUserId";
COMMIT;
