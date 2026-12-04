import { PITCH_SLOT_RELEASED_TOPIC, pitchSlotReleasedEventSchema } from "@hooma/contracts/pitch";
import {
  calculatePitchRentalQuote,
  pitchRentalQuoteFactsFromProjection as toQuoteFacts,
} from "@hooma/domain/pitch";
import {
  lockPitchResourceRow,
  pitchRentalQuoteFactsSelect as resourceFactsSelect,
  type PrismaClient,
} from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";
import type { PitchAvailabilityWatchNotifier } from "../notifications/pitch-availability-watch-notifier.js";

export function createPitchSlotReleasedHandler(
  database: PrismaClient,
  notifier: PitchAvailabilityWatchNotifier,
  clock: () => Date = () => new Date(),
): OutboxHandler {
  const batchSize = 500;
  return async (event) => {
    const payload = pitchSlotReleasedEventSchema.parse(event.payload);
    const now = clock();
    await database.$transaction(async (tx) => {
      if (!(await lockPitchResourceRow(tx, payload.resourceId))) return;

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
        select: resourceFactsSelect,
      });
      if (!resource) return;
      const facts = toQuoteFacts(resource);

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
        select: { id: true, startsAt: true, endsAt: true },
        orderBy: { id: "asc" },
        take: batchSize + 1,
      });

      const page = candidates.slice(0, batchSize);
      if (!page.length) return;
      const rangeStart = page.reduce(
        (earliest, watch) => (watch.startsAt < earliest ? watch.startsAt : earliest),
        page[0]!.startsAt,
      );
      const rangeEnd = page.reduce(
        (latest, watch) => (watch.endsAt > latest ? watch.endsAt : latest),
        page[0]!.endsAt,
      );
      const [bookings, blocks] = await Promise.all([
        tx.pitchBooking.findMany({
          where: {
            resourceId: payload.resourceId,
            status: "ACTIVE",
            startsAt: { lt: rangeEnd },
            endsAt: { gt: rangeStart },
          },
          select: { startsAt: true, endsAt: true },
        }),
        tx.pitchScheduleBlock.findMany({
          where: {
            resourceId: payload.resourceId,
            cancelledAt: null,
            startsAt: { lt: rangeEnd },
            endsAt: { gt: rangeStart },
          },
          select: { startsAt: true, endsAt: true },
        }),
      ]);
      const conflicts = [...bookings, ...blocks];
      const eligibility = new Map<string, boolean>();
      const eligibleIds: string[] = [];
      for (const watch of page) {
        const start = watch.startsAt.getTime();
        const end = watch.endsAt.getTime();
        const key = `${start}:${end}`;
        let eligible = eligibility.get(key);
        if (eligible === undefined) {
          const durationMinutes = (end - start) / 60_000;
          const quote = Number.isInteger(durationMinutes)
            ? calculatePitchRentalQuote(
                facts,
                { startsAt: watch.startsAt.toISOString(), durationMinutes },
                [],
                now,
              )
            : null;
          eligible =
            quote?.kind === "QUOTED" &&
            Date.parse(quote.quote.endsAt) === end &&
            !conflicts.some(
              (conflict) => conflict.startsAt < watch.endsAt && conflict.endsAt > watch.startsAt,
            );
          eligibility.set(key, eligible);
        }
        if (eligible) eligibleIds.push(watch.id);
      }

      if (eligibleIds.length) {
        // The update still rechecks each watch under the same transaction. Notify only
        // the rows actually claimed, without two database round trips for every watcher.
        const claimed = await tx.pitchAvailabilityWatch.updateManyAndReturn({
          where: {
            id: { in: eligibleIds },
            notifiedAt: null,
            cancelledAt: null,
            expiredAt: null,
            expiresAt: { gt: now },
          },
          data: { notifiedAt: now },
          select: { id: true, userId: true },
        });
        await notifier.writeInTransaction(tx, {
          watches: claimed.map(({ id, userId }) => ({ watchId: id, recipientUserId: userId })),
          placeId: payload.placeId,
          createdAt: now,
        });
      }

      if (candidates.length > batchSize) {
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
