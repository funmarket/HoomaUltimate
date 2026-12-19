import { scopedWhistleUsage, type WhistleQuotaScope } from "../domain/ordinary-whistle-quota.js";
import { canonicalTimeZone, nextLocalMidnight } from "@hooma/domain/time";
import {
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  whistleNotificationRequestedSchema,
} from "@hooma/contracts/whistle";
import { utcTimestamp, Prisma, type PrismaClient } from "@hooma/database";
import { WhistleSendExpiredError } from "../domain/whistle-send-error.js";
import type {
  WhistleContextType,
  WhistleListCursor,
  WhistleMetadataRecord,
  WhistleMetadataInsert,
  WhistleRepository,
} from "../application/whistle.repository.js";

type MetadataRow = {
  id: string;
  authorUserId: string;
  contextType: WhistleContextType;
  contextId: string;
  createdAt: Date;
  expiresAt: Date;
  displayName: string | null;
  username: string | null;
  photoUrl: string | null;
};

function rowToRecord(row: MetadataRow): WhistleMetadataRecord {
  return {
    id: row.id,
    authorUserId: row.authorUserId,
    contextType: row.contextType,
    contextId: row.contextId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    author: {
      presentation:
        row.displayName && row.username
          ? { displayName: row.displayName, username: row.username, photoUrl: row.photoUrl }
          : null,
    },
  };
}

export class PrismaWhistleRepository implements WhistleRepository {
  constructor(private readonly db: PrismaClient) {}

  async createWithDailyQuota(
    input: WhistleMetadataInsert & {
      timeZone: string;
      dailyLimit: number;
      quotaScope?: WhistleQuotaScope;
      notificationRecipientUserId?: string;
      notifyPublicParticipants?: boolean;
    },
  ): Promise<(WhistleMetadataRecord & { quotaUsed: number; resetsAt: Date }) | null> {
    return this.db.$transaction(async (tx) => {
      const quota = await this.lockQuota(tx, input.authorUserId, input.createdAt, input.timeZone);
      const scope = input.quotaScope ?? "PRIVATE";
      const used = scopedWhistleUsage(quota, scope);
      if (used >= input.dailyLimit) return null;
      const row = await this.insertActiveMetadata(tx, input);
      if (input.notificationRecipientUserId || input.notifyPublicParticipants) {
        const payload = whistleNotificationRequestedSchema.parse({
          recipientUserId: input.notificationRecipientUserId,
          ...(input.notifyPublicParticipants ? { publicParticipants: true as const } : {}),
          actorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          whistleId: row.id,
          createdAt: row.createdAt.toISOString(),
        });
        await tx.outboxEvent.create({
          data: { topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC, payload },
        });
      }
      await tx.whistleQuota.update({
        where: { userId: input.authorUserId },
        data: {
          used: { increment: 1 },
          [scope === "GROUP" ? "groupUsed" : "privateUsed"]: { increment: 1 },
        },
      });
      return { ...row, quotaUsed: used + 1, resetsAt: quota.resetsAt };
    });
  }

  createMatchMessage(input: WhistleMetadataInsert): Promise<WhistleMetadataRecord> {
    return this.db.$transaction(async (tx) => {
      const row = await this.insertActiveMetadata(tx, input);
      const presentation = await tx.userPresentation.findUnique({
        where: { userId: input.authorUserId },
        select: { displayName: true, username: true, photoUrl: true },
      });
      return { ...row, author: { presentation } };
    });
  }

  async extendMatchMessages(
    gameId: string,
    closesAt: Date,
    extendBodies: (ids: readonly string[]) => Promise<readonly string[]>,
  ): Promise<void> {
    const batchSize = 100;
    let afterId = "";
    for (;;) {
      const ids = await this.db.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "WhistleMetadata"
          WHERE "contextType" = 'TEAM_GAME' AND "contextId" = ${gameId}
            AND "id" > ${afterId}
            AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
            AND "expiresAt" < ${utcTimestamp(closesAt)}
          ORDER BY "id" LIMIT ${batchSize} FOR UPDATE
        `;
        const ids = rows.map(({ id }) => id);
        if (ids.length) {
          const live = await extendBodies(ids);
          if (live.length) {
            await tx.whistleMetadata.updateMany({
              where: { id: { in: [...live] } },
              data: { expiresAt: closesAt },
            });
          }
        }
        return ids;
      });
      if (ids.length < batchSize) return;
      afterId = ids[ids.length - 1]!;
    }
  }

  private async insertActiveMetadata(
    database: Pick<Prisma.TransactionClient, "$queryRaw">,
    input: WhistleMetadataInsert,
  ): Promise<WhistleMetadataRecord> {
    const rows = await database.$queryRaw<MetadataRow[]>(Prisma.sql`
      INSERT INTO "WhistleMetadata" ("id", "authorUserId", "contextType", "contextId", "createdAt", "expiresAt")
      SELECT ${input.id}, ${input.authorUserId}, CAST(${input.contextType} AS "WhistleContextType"), ${input.contextId}, ${utcTimestamp(input.createdAt)}, ${utcTimestamp(input.expiresAt)}
      WHERE ${utcTimestamp(input.expiresAt)} > (clock_timestamp() AT TIME ZONE 'UTC')
      RETURNING "id", "authorUserId", "contextType", "contextId", "createdAt", "expiresAt",
        NULL::text AS "displayName", NULL::text AS "username", NULL::text AS "photoUrl"
    `);
    const row = rows[0];
    // clock_timestamp(), unlike transaction-start time, includes time spent waiting
    // for the account lock. Throwing also rolls back any quota-zone/reset adoption.
    if (!row) throw new WhistleSendExpiredError();
    return rowToRecord(row);
  }

  private async lockQuota(
    tx: Prisma.TransactionClient,
    userId: string,
    now: Date,
    requestedZone?: string,
  ) {
    // One account lock, independent of zone/date, serializes both sends and zone transitions.
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`whistle-quota:${userId}`}, 0))`,
    );
    const current = await tx.whistleQuota.findUnique({ where: { userId } });
    const timeZone = canonicalTimeZone(requestedZone ?? current?.timeZone ?? "UTC");
    let used = current?.used ?? 0;
    const aligned =
      current &&
      current.scopeResetsAt?.getTime() === current.resetsAt.getTime() &&
      current.groupUsed + current.privateUsed <= current.used;
    let groupUsed = aligned ? current.groupUsed : 0;
    let privateUsed = aligned ? current.privateUsed : 0;
    let resetsAt = current?.resetsAt ?? nextLocalMidnight(now, timeZone);
    if (current && now >= current.resetsAt) {
      used = 0;
      groupUsed = 0;
      privateUsed = 0;
      resetsAt = nextLocalMidnight(now, current.timeZone);
    }
    if (current && timeZone !== current.timeZone) {
      // Travel/manual switching cannot advance a promised reset or replenish usage.
      resetsAt = nextLocalMidnight(
        new Date(Math.max(now.getTime(), resetsAt.getTime() - 1)),
        timeZone,
      );
    }
    if (
      aligned &&
      timeZone === current.timeZone &&
      used === current.used &&
      resetsAt.getTime() === current.resetsAt.getTime()
    )
      return current;
    const window = { timeZone, used, resetsAt, groupUsed, privateUsed, scopeResetsAt: resetsAt };
    return tx.whistleQuota.upsert({
      where: { userId },
      create: { userId, ...window },
      update: window,
    });
  }

  quota(userId: string, now: Date, timeZone?: string) {
    return this.db.$transaction((tx) => this.lockQuota(tx, userId, now, timeZone));
  }

  async findActiveById(id: string, now: Date): Promise<WhistleMetadataRecord | null> {
    return this.db.whistleMetadata.findFirst({
      where: { id, expiresAt: { gt: now } },
      include: {
        author: {
          select: {
            presentation: { select: { username: true, displayName: true, photoUrl: true } },
          },
        },
      },
    });
  }

  async listActive(
    contextType: WhistleContextType,
    contextId: string,
    now: Date,
    limit: number,
    cursor?: WhistleListCursor,
  ): Promise<WhistleMetadataRecord[]> {
    const cursorPredicate = cursor
      ? Prisma.sql`AND (
          w."createdAt" < ${utcTimestamp(cursor.createdAt)}
          OR (w."createdAt" = ${utcTimestamp(cursor.createdAt)} AND w."id" < ${cursor.id})
        )`
      : Prisma.sql``;
    const rows = await this.db.$queryRaw<MetadataRow[]>(Prisma.sql`
      SELECT w."id", w."authorUserId", w."contextType", w."contextId", w."createdAt", w."expiresAt",
        p."displayName", p."username", p."photoUrl"
      FROM "WhistleMetadata" w
      LEFT JOIN "UserPresentation" p ON p."userId" = w."authorUserId"
      WHERE w."contextType" = CAST(${contextType} AS "WhistleContextType")
        AND w."contextId" = ${contextId}
        AND w."expiresAt" > ${utcTimestamp(now)}
        ${cursorPredicate}
      ORDER BY w."createdAt" DESC, w."id" DESC
      LIMIT ${limit}
    `);
    return rows.map(rowToRecord);
  }
}
