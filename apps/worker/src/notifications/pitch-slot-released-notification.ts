import { PITCH_SLOT_RELEASED_TOPIC, pitchSlotReleasedEventSchema } from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createPitchSlotReleasedNotificationHandler(
  database: PrismaClient,
  clock: () => Date = () => new Date(),
): OutboxHandler {
  const notificationBatchSize = 500;
  return async (event) => {
    const payload = pitchSlotReleasedEventSchema.parse(event.payload);
    const now = clock();
    await database.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "PitchResource" WHERE "id" = ${payload.resourceId} FOR UPDATE
      `);
      if (!locked.length) return;

      const resource = await tx.pitchResource.findFirst({
        where: {
          id: payload.resourceId,
          archivedAt: null,
          pitchCapability: {
            placeId: payload.placeId,
            kind: "PITCH",
            status: "APPROVED",
            place: { moderationStatus: "APPROVED", archivedAt: null },
          },
        },
        select: { id: true },
      });
      if (!resource) return;

      const candidates = await tx.pitchAvailabilityWatch.findMany({
        where: {
          resourceId: payload.resourceId,
          startsAt: { lt: new Date(payload.endsAt) },
          endsAt: { gt: new Date(payload.startsAt) },
          ...(payload.afterWatchId ? { id: { gt: payload.afterWatchId } } : {}),
          expiresAt: { gt: now },
          notifiedAt: null,
          cancelledAt: null,
          expiredAt: null,
        },
        select: { id: true, userId: true, startsAt: true, endsAt: true },
        orderBy: { id: "asc" },
        take: notificationBatchSize + 1,
      });

      const page = candidates.slice(0, notificationBatchSize);
      for (const watch of page) {
        const [bookingConflict, blockConflict] = await Promise.all([
          tx.pitchBooking.findFirst({
            where: {
              resourceId: payload.resourceId,
              status: "ACTIVE",
              startsAt: { lt: watch.endsAt },
              endsAt: { gt: watch.startsAt },
            },
            select: { id: true },
          }),
          tx.pitchScheduleBlock.findFirst({
            where: {
              resourceId: payload.resourceId,
              cancelledAt: null,
              startsAt: { lt: watch.endsAt },
              endsAt: { gt: watch.startsAt },
            },
            select: { id: true },
          }),
        ]);
        if (bookingConflict || blockConflict) continue;

        const changed = await tx.pitchAvailabilityWatch.updateMany({
          where: {
            id: watch.id,
            notifiedAt: null,
            cancelledAt: null,
            expiredAt: null,
            expiresAt: { gt: now },
          },
          data: { notifiedAt: now },
        });
        if (changed.count !== 1) continue;

        await tx.userNotification.upsert({
          where: { dedupeKey: `pitch-slot-available:${watch.id}` },
          create: {
            recipientUserId: watch.userId,
            actorUserId: null,
            type: "PITCH_SLOT_AVAILABLE",
            contextType: "PITCH_AVAILABILITY",
            contextId: payload.placeId,
            dedupeKey: `pitch-slot-available:${watch.id}`,
            createdAt: now,
          },
          update: {},
        });
      }

      if (candidates.length > notificationBatchSize) {
        const afterWatchId = page.at(-1)?.id;
        if (afterWatchId) {
          await tx.outboxEvent.create({
            data: {
              topic: PITCH_SLOT_RELEASED_TOPIC,
              aggregateType: "PitchResource",
              aggregateId: payload.resourceId,
              payload: { ...payload, afterWatchId },
            },
          });
        }
      }
    });
  };
}
