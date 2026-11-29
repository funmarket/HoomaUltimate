import {
  WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
  watchCulturalPosterCleanupPayloadSchema,
} from "@hooma/contracts/events";
import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  WatchCulturalPosterDescriptor,
  WatchCulturalPosterRepository,
} from "../application/watch-cultural-poster.repository.js";
import { watchCulturalPosterPath } from "../application/watch-cultural-poster.service.js";

const descriptorSelect = {
  eventId: true,
  posterMediaId: true,
  posterObjectKey: true,
  posterContentType: true,
  posterSizeBytes: true,
} as const;

export class PrismaWatchCulturalPosterRepository implements WatchCulturalPosterRepository {
  constructor(private readonly db: PrismaClient) {}

  async prepare(input: WatchCulturalPosterDescriptor): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: input.mediaId,
        topic: WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
        aggregateType: "WatchCulturalEventDetails",
        aggregateId: input.eventId,
        payload: payload(input),
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async adopt(input: WatchCulturalPosterDescriptor): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await lockOwner(tx, input.eventId);
      const current = await tx.watchCulturalEventDetails.findUniqueOrThrow({
        where: { eventId: input.eventId },
        select: descriptorSelect,
      });
      const now = new Date();
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !intent ||
        intent.topic !== WATCH_CULTURAL_POSTER_RECONCILE_TOPIC ||
        intent.aggregateType !== "WatchCulturalEventDetails" ||
        intent.aggregateId !== input.eventId ||
        intent.status !== "PENDING" ||
        intent.claimedAt !== null ||
        intent.availableAt <= now
      ) {
        throw new Error("Cultural poster upload intent is missing, claimed, expired, or changed");
      }
      const intentPayload = watchCulturalPosterCleanupPayloadSchema.parse(intent.payload);
      if (
        intentPayload.eventId !== input.eventId ||
        intentPayload.mediaId !== input.mediaId ||
        intentPayload.objectKey !== input.objectKey
      ) {
        throw new Error("Cultural poster upload intent is missing, claimed, expired, or changed");
      }
      const consumed = await tx.outboxEvent.deleteMany({
        where: {
          id: input.mediaId,
          status: "PENDING",
          claimedAt: null,
          availableAt: { gt: now },
        },
      });
      if (consumed.count !== 1) {
        throw new Error("Cultural poster upload intent is missing, claimed, expired, or changed");
      }
      await tx.watchCulturalEventDetails.update({
        where: { eventId: input.eventId },
        data: {
          imageUrl: watchCulturalPosterPath(input.eventId, input.mediaId),
          posterMediaId: input.mediaId,
          posterObjectKey: input.objectKey,
          posterContentType: input.contentType,
          posterSizeBytes: input.sizeBytes,
        },
      });
      const previous = descriptor(current);
      if (previous) await scheduleCleanup(tx, previous);
    });
  }

  async current(eventId: string, mediaId: string): Promise<WatchCulturalPosterDescriptor | null> {
    const row = await this.db.watchCulturalEventDetails.findUnique({
      where: { eventId },
      select: descriptorSelect,
    });
    const current = row ? descriptor(row) : null;
    return current?.mediaId === mediaId ? current : null;
  }

  async remove(eventId: string): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await lockOwner(tx, eventId);
      const current = await tx.watchCulturalEventDetails.findUnique({
        where: { eventId },
        select: { ...descriptorSelect, imageUrl: true },
      });
      if (!current?.imageUrl) return false;
      await tx.watchCulturalEventDetails.update({
        where: { eventId },
        data: {
          imageUrl: null,
          posterMediaId: null,
          posterObjectKey: null,
          posterContentType: null,
          posterSizeBytes: null,
        },
      });
      const previous = descriptor(current);
      if (previous) await scheduleCleanup(tx, previous);
      return true;
    });
  }
}

async function lockOwner(tx: Prisma.TransactionClient, eventId: string): Promise<void> {
  await tx.$queryRaw`SELECT "eventId" FROM "WatchCulturalEventDetails" WHERE "eventId" = ${eventId} FOR UPDATE`;
}

async function scheduleCleanup(
  tx: Prisma.TransactionClient,
  input: WatchCulturalPosterDescriptor,
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      id: input.mediaId,
      topic: WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
      aggregateType: "WatchCulturalEventDetails",
      aggregateId: input.eventId,
      payload: payload(input),
      availableAt: new Date(),
    },
  });
}

function payload(input: WatchCulturalPosterDescriptor) {
  return { eventId: input.eventId, mediaId: input.mediaId, objectKey: input.objectKey };
}

function descriptor(row: {
  readonly eventId: string;
  readonly posterMediaId: string | null;
  readonly posterObjectKey: string | null;
  readonly posterContentType: string | null;
  readonly posterSizeBytes: number | null;
}): WatchCulturalPosterDescriptor | null {
  if (
    !row.posterMediaId ||
    !row.posterObjectKey ||
    row.posterContentType !== "image/webp" ||
    !row.posterSizeBytes
  ) {
    return null;
  }
  return {
    eventId: row.eventId,
    mediaId: row.posterMediaId,
    objectKey: row.posterObjectKey,
    contentType: "image/webp",
    sizeBytes: row.posterSizeBytes,
  };
}
