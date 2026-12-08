import { WHISTLE_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/whistle";
import { Prisma, type PrismaClient } from "@hooma/database";

const DEFAULT_BATCH_SIZE = 500;

export type WhistleCleanupDatabase = Pick<PrismaClient, "$executeRaw">;

export interface WhistleCleanupResult {
  readonly deletedMetadata: number;
}

export async function cleanupExpiredWhistles(
  database: WhistleCleanupDatabase,
  now: Date = new Date(),
  batchSize = DEFAULT_BATCH_SIZE,
): Promise<WhistleCleanupResult> {
  const boundedBatchSize = Math.max(1, Math.min(1_000, Math.trunc(batchSize)));
  const firstOfUtcDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const deleted = await database.$executeRaw(Prisma.sql`
    WITH expired AS MATERIALIZED (
      SELECT "id"
      FROM "WhistleMetadata"
      WHERE "expiresAt" <= ${now}
      ORDER BY "expiresAt" ASC, "id" ASC
      LIMIT ${boundedBatchSize}
      FOR UPDATE SKIP LOCKED
    ),
    old_notices AS MATERIALIZED (
      SELECT n."id" FROM "UserNotification" n
      WHERE n."type" IN ('RIDE_WHISTLE', 'DIRECT_USER_WHISTLE')
        AND n."createdAt" < ${firstOfUtcDay}
        AND NOT EXISTS (
          SELECT 1 FROM "WhistleMetadata" w WHERE w."id" = n."whistleId"
        )
      ORDER BY n."createdAt", n."id" LIMIT ${boundedBatchSize}
    ),
    old_intents AS MATERIALIZED (
      SELECT e."id" FROM "OutboxEvent" e
      WHERE e."topic" = ${WHISTLE_NOTIFICATION_REQUESTED_TOPIC}
        AND e."createdAt" < ${firstOfUtcDay}
        AND NOT EXISTS (
          SELECT 1 FROM "WhistleMetadata" w WHERE w."id" = e."payload"->>'whistleId'
        )
      ORDER BY e."createdAt", e."id" LIMIT ${boundedBatchSize}
    ),
    removed_notices AS (
      DELETE FROM "UserNotification" n
      WHERE n."type" IN ('RIDE_WHISTLE', 'DIRECT_USER_WHISTLE')
        AND (n."whistleId" IN (SELECT "id" FROM expired) OR n."id" IN (SELECT "id" FROM old_notices))
    ),
    removed_intents AS (
      DELETE FROM "OutboxEvent" e
      WHERE e."topic" = ${WHISTLE_NOTIFICATION_REQUESTED_TOPIC}
        AND (e."payload"->>'whistleId' IN (SELECT "id" FROM expired) OR e."id" IN (SELECT "id" FROM old_intents))
    )
    DELETE FROM "WhistleMetadata" w
    USING expired
    WHERE w."id" = expired."id"
  `);

  return { deletedMetadata: Number(deleted) };
}
