import type { PrismaClient } from "@hooma/database";

/**
 * The board row serializes this with referee commands. PostgreSQL rechecks the deadline
 * after a competing write, so a resume or final whistle can clear or move it safely.
 * Expiration closes the card and abandons the TeamGame without inventing an official result.
 */
export async function expireRefereeBoards(
  database: PrismaClient,
  now = new Date(),
): Promise<number> {
  return database.$executeRaw`
    WITH expired AS (
    UPDATE "OfficiatingMatch"
    SET
      "elapsedBeforePeriodSeconds" = "elapsedBeforePeriodSeconds" +
        CASE WHEN "periodStartedAt" IS NULL THEN 0 ELSE
          GREATEST(0, FLOOR(EXTRACT(EPOCH FROM ("operationalDeadlineAt" - "periodStartedAt"))))::integer
        END,
      "firstHalfStoppageSeconds" = "firstHalfStoppageSeconds" +
        CASE WHEN "phase" = 'FIRST_HALF' AND "stoppageStartedAt" IS NOT NULL THEN
          GREATEST(0, FLOOR(EXTRACT(EPOCH FROM ("operationalDeadlineAt" - "stoppageStartedAt"))))::integer
        ELSE 0 END,
      "secondHalfStoppageSeconds" = "secondHalfStoppageSeconds" +
        CASE WHEN "phase" = 'SECOND_HALF' AND "stoppageStartedAt" IS NOT NULL THEN
          GREATEST(0, FLOOR(EXTRACT(EPOCH FROM ("operationalDeadlineAt" - "stoppageStartedAt"))))::integer
        ELSE 0 END,
      "periodStartedAt" = NULL,
      "stoppageStartedAt" = NULL,
      "timedOutAt" = "operationalDeadlineAt",
      "operationalDeadlineAt" = NULL,
      "revision" = "revision" + 1,
      "updatedAt" = (CAST(${now.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
    WHERE "operationalDeadlineAt" <= (CAST(${now.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
      AND "timedOutAt" IS NULL
      AND "phase" <> 'FULL_TIME'
    RETURNING "teamGameId"
    )
    UPDATE "TeamGame" AS game
    SET "status" = 'ABANDONED', "updatedAt" = (CAST(${now.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
    FROM expired
    WHERE game."id" = expired."teamGameId" AND game."status" = 'CONFIRMED'
  `;
}
