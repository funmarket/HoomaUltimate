import {
  WATCH_MATCH_LOGO_RECONCILE_TOPIC,
  watchMatchLogoCleanupPayloadSchema,
} from "@hooma/contracts/events";
import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  WatchMatchLogoDescriptor,
  WatchMatchLogoRepository,
  WatchMatchLogoSlot,
} from "../application/watch-match-logo.repository.js";
import { watchMatchLogoPath } from "../application/watch-match-logo.service.js";

const fields = {
  teamOne: {
    url: "teamOneLogoUrl",
    mediaId: "teamOneLogoMediaId",
    objectKey: "teamOneLogoObjectKey",
    contentType: "teamOneLogoContentType",
    sizeBytes: "teamOneLogoSizeBytes",
  },
  teamTwo: {
    url: "teamTwoLogoUrl",
    mediaId: "teamTwoLogoMediaId",
    objectKey: "teamTwoLogoObjectKey",
    contentType: "teamTwoLogoContentType",
    sizeBytes: "teamTwoLogoSizeBytes",
  },
} as const;

export class PrismaWatchMatchLogoRepository implements WatchMatchLogoRepository {
  constructor(private readonly db: PrismaClient) {}

  async prepare(input: WatchMatchLogoDescriptor): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: input.mediaId,
        topic: WATCH_MATCH_LOGO_RECONCILE_TOPIC,
        aggregateType: "WatchEventDetails",
        aggregateId: input.eventId,
        payload: payload(input),
        availableAt: new Date(Date.now() + 60 * 60_000),
      },
    });
  }

  async adopt(input: WatchMatchLogoDescriptor): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await lockOwner(tx, input.eventId);
      const current = await tx.watchEventDetails.findUniqueOrThrow({
        where: { eventId: input.eventId },
      });
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      const now = new Date();
      if (
        !intent ||
        intent.topic !== WATCH_MATCH_LOGO_RECONCILE_TOPIC ||
        intent.aggregateType !== "WatchEventDetails" ||
        intent.aggregateId !== input.eventId ||
        intent.status !== "PENDING" ||
        intent.claimedAt ||
        intent.availableAt <= now
      )
        throw new Error("Match logo upload intent is missing, claimed, expired, or changed");
      const parsed = watchMatchLogoCleanupPayloadSchema.parse(intent.payload);
      if (
        parsed.eventId !== input.eventId ||
        parsed.slot !== input.slot ||
        parsed.mediaId !== input.mediaId ||
        parsed.objectKey !== input.objectKey
      )
        throw new Error("Match logo upload intent is missing, claimed, expired, or changed");
      const consumed = await tx.outboxEvent.deleteMany({
        where: { id: input.mediaId, status: "PENDING", claimedAt: null, availableAt: { gt: now } },
      });
      if (consumed.count !== 1)
        throw new Error("Match logo upload intent is missing, claimed, expired, or changed");
      const slot = fields[input.slot];
      await tx.watchEventDetails.update({
        where: { eventId: input.eventId },
        data: {
          [slot.url]: watchMatchLogoPath(input.eventId, input.slot, input.mediaId),
          [slot.mediaId]: input.mediaId,
          [slot.objectKey]: input.objectKey,
          [slot.contentType]: input.contentType,
          [slot.sizeBytes]: input.sizeBytes,
        },
      });
      const previous = descriptor(current, input.eventId, input.slot);
      if (previous) await scheduleCleanup(tx, previous);
    });
  }

  async current(
    eventId: string,
    slotName: WatchMatchLogoSlot,
    mediaId: string,
  ): Promise<WatchMatchLogoDescriptor | null> {
    const row = await this.db.watchEventDetails.findUnique({ where: { eventId } });
    const current = row ? descriptor(row, eventId, slotName) : null;
    return current?.mediaId === mediaId ? current : null;
  }

  async remove(eventId: string, slotName: WatchMatchLogoSlot): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await lockOwner(tx, eventId);
      const row = await tx.watchEventDetails.findUnique({ where: { eventId } });
      if (!row) return false;
      const slot = fields[slotName];
      if (!row[slot.url]) return false;
      await tx.watchEventDetails.update({
        where: { eventId },
        data: {
          [slot.url]: null,
          [slot.mediaId]: null,
          [slot.objectKey]: null,
          [slot.contentType]: null,
          [slot.sizeBytes]: null,
        },
      });
      const previous = descriptor(row, eventId, slotName);
      if (previous) await scheduleCleanup(tx, previous);
      return true;
    });
  }
}

async function lockOwner(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT "eventId" FROM "WatchEventDetails" WHERE "eventId" = ${eventId} FOR UPDATE`;
}

function payload(input: WatchMatchLogoDescriptor) {
  return {
    eventId: input.eventId,
    slot: input.slot,
    mediaId: input.mediaId,
    objectKey: input.objectKey,
  };
}

async function scheduleCleanup(tx: Prisma.TransactionClient, input: WatchMatchLogoDescriptor) {
  await tx.outboxEvent.create({
    data: {
      id: input.mediaId,
      topic: WATCH_MATCH_LOGO_RECONCILE_TOPIC,
      aggregateType: "WatchEventDetails",
      aggregateId: input.eventId,
      payload: payload(input),
      availableAt: new Date(),
    },
  });
}

function descriptor(
  row: Record<string, unknown>,
  eventId: string,
  slotName: WatchMatchLogoSlot,
): WatchMatchLogoDescriptor | null {
  const slot = fields[slotName];
  const mediaId = row[slot.mediaId];
  const objectKey = row[slot.objectKey];
  const contentType = row[slot.contentType];
  const sizeBytes = row[slot.sizeBytes];
  if (
    typeof mediaId !== "string" ||
    typeof objectKey !== "string" ||
    contentType !== "image/webp" ||
    typeof sizeBytes !== "number" ||
    sizeBytes <= 0
  )
    return null;
  return { eventId, slot: slotName, mediaId, objectKey, contentType: "image/webp", sizeBytes };
}
