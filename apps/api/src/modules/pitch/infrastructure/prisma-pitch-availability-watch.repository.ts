import {
  pitchRentalCurrencySchema,
  type PitchAvailabilityWatchSummary,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  PitchAvailabilityWatchCancelOutcome,
  PitchAvailabilityWatchCreateOutcome,
  PitchAvailabilityWatchEligibility,
  PitchAvailabilityWatchRepository,
} from "../application/pitch-availability-watch.repository.js";
import type {
  PitchRentalConflict,
  PitchRentalQuoteFacts,
} from "../application/pitch-rental-quote.policy.js";

const watchSelect = Prisma.validator<Prisma.PitchAvailabilityWatchSelect>()({
  id: true,
  resourceId: true,
  startsAt: true,
  endsAt: true,
  expiresAt: true,
  notifiedAt: true,
  cancelledAt: true,
  expiredAt: true,
});

type WatchRow = Prisma.PitchAvailabilityWatchGetPayload<{ select: typeof watchSelect }>;

function toSummary(row: WatchRow): PitchAvailabilityWatchSummary {
  return {
    id: row.id,
    resourceId: row.resourceId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    notifiedAt: row.notifiedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    expiredAt: row.expiredAt?.toISOString() ?? null,
  };
}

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
      currency:
        row.currency === null
          ? null
          : (pitchRentalCurrencySchema.parse(
              row.currency,
            ) as PitchRentalQuoteFacts["resource"]["currency"]),
    },
    schedules: row.schedules,
    rateRules: row.rateRules,
  };
}

export class PrismaPitchAvailabilityWatchRepository implements PitchAvailabilityWatchRepository {
  constructor(private readonly db: PrismaClient) {}

  async createIfOccupied(input: {
    readonly userId: string;
    readonly placeId: string;
    readonly resourceId: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly now: Date;
    readonly evaluate: (
      facts: PitchRentalQuoteFacts,
      conflicts: readonly PitchRentalConflict[],
      now: Date,
    ) => PitchAvailabilityWatchEligibility;
  }): Promise<PitchAvailabilityWatchCreateOutcome> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "PitchResource" WHERE "id" = ${input.resourceId} FOR UPDATE
      `);
      if (!locked.length) return { kind: "RESOURCE_NOT_FOUND" };

      const existing = await tx.pitchAvailabilityWatch.findUnique({
        where: {
          userId_resourceId_startsAt_endsAt: {
            userId: input.userId,
            resourceId: input.resourceId,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
          },
        },
        select: watchSelect,
      });
      if (existing) return { kind: "IDEMPOTENT", watch: toSummary(existing) };

      const resource = await tx.pitchResource.findFirst({
        where: {
          id: input.resourceId,
          archivedAt: null,
          pitchCapability: {
            placeId: input.placeId,
            kind: "PITCH",
            status: "APPROVED",
            place: { moderationStatus: "APPROVED", archivedAt: null },
          },
        },
        select: resourceFactsSelect,
      });
      if (!resource) return { kind: "RESOURCE_NOT_FOUND" };

      const [blocks, bookings] = await Promise.all([
        tx.pitchScheduleBlock.findMany({
          where: {
            resourceId: input.resourceId,
            cancelledAt: null,
            startsAt: { lt: input.endsAt },
            endsAt: { gt: input.startsAt },
          },
          select: { startsAt: true, endsAt: true },
        }),
        tx.pitchBooking.findMany({
          where: {
            resourceId: input.resourceId,
            status: "ACTIVE",
            startsAt: { lt: input.endsAt },
            endsAt: { gt: input.startsAt },
          },
          select: { startsAt: true, endsAt: true },
        }),
      ]);
      const eligibility = input.evaluate(
        toQuoteFacts(resource),
        [...blocks, ...bookings],
        input.now,
      );
      if (eligibility !== "WATCHABLE") {
        return { kind: eligibility === "NOT_BOOKABLE" ? "NOT_BOOKABLE" : "NOT_OCCUPIED" };
      }

      const watch = await tx.pitchAvailabilityWatch.create({
        data: {
          userId: input.userId,
          resourceId: input.resourceId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          expiresAt: input.startsAt,
        },
        select: watchSelect,
      });
      return { kind: "CREATED", watch: toSummary(watch) };
    });
  }

  async cancel(
    userId: string,
    watchId: string,
    now: Date,
  ): Promise<PitchAvailabilityWatchCancelOutcome> {
    return this.db.$transaction(async (tx) => {
      const current = await tx.pitchAvailabilityWatch.findFirst({
        where: { id: watchId, userId },
        select: { id: true, cancelledAt: true, notifiedAt: true, expiredAt: true },
      });
      if (!current) return { kind: "NOT_FOUND" };
      if (current.cancelledAt || current.notifiedAt || current.expiredAt) {
        return { kind: "ALREADY_CLOSED" };
      }
      const changed = await tx.pitchAvailabilityWatch.updateMany({
        where: { id: current.id, userId, cancelledAt: null, notifiedAt: null, expiredAt: null },
        data: { cancelledAt: now },
      });
      return { kind: changed.count === 1 ? "CANCELLED" : "ALREADY_CLOSED" };
    });
  }
}
