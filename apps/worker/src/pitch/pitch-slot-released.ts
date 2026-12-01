import {
  PITCH_SLOT_RELEASED_TOPIC,
  pitchRentalCurrencySchema,
  pitchSlotReleasedEventSchema,
} from "@hooma/contracts/pitch";
import { calculatePitchRentalQuote, type PitchRentalQuoteFacts } from "@hooma/domain/pitch";
import { lockPitchResourceRow, Prisma, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";
import type { PitchAvailabilityWatchNotifier } from "../notifications/pitch-availability-watch-notifier.js";

const resourceFactsSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  schedules: { select: { weekday: true, startMinute: true, endMinute: true } },
  rateRules: { select: { weekday: true, startMinute: true, endMinute: true, priceMinor: true } },
  pitchCapability: {
    select: {
      place: { select: { id: true, countryCode: true, timezone: true } },
    },
  },
});

function toQuoteFacts(
  row: Prisma.PitchResourceGetPayload<{ select: typeof resourceFactsSelect }>,
): PitchRentalQuoteFacts {
  return {
    place: {
      id: row.pitchCapability.place.id,
      countryCode: row.pitchCapability.place.countryCode,
      timeZone: row.pitchCapability.place.timezone,
    },
    resource: {
      id: row.id,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency: row.currency === null ? null : pitchRentalCurrencySchema.parse(row.currency),
    },
    schedules: row.schedules,
    rateRules: row.rateRules,
  };
}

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
        select: { id: true, userId: true, startsAt: true, endsAt: true },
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
      for (const watch of page) {
        const durationMinutes = (watch.endsAt.getTime() - watch.startsAt.getTime()) / 60_000;
        if (!Number.isInteger(durationMinutes)) continue;
        const quote = calculatePitchRentalQuote(
          facts,
          { startsAt: watch.startsAt.toISOString(), durationMinutes },
          [],
          now,
        );
        if (quote.kind !== "QUOTED" || Date.parse(quote.quote.endsAt) !== watch.endsAt.getTime()) {
          continue;
        }

        if (
          conflicts.some(
            (conflict) => conflict.startsAt < watch.endsAt && conflict.endsAt > watch.startsAt,
          )
        )
          continue;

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
        await notifier.writeInTransaction(tx, {
          watchId: watch.id,
          recipientUserId: watch.userId,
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
