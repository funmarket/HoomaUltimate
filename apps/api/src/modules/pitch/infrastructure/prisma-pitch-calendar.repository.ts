import type { PitchRentalCurrency } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  PitchCalendarRange,
  PitchCalendarRepository,
  PitchCalendarSource,
} from "../application/pitch-calendar.repository.js";

const sourceSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  name: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  archivedAt: true,
  schedules: { select: { weekday: true, startMinute: true, endMinute: true } },
  rateRules: {
    select: { weekday: true, startMinute: true, endMinute: true, priceMinor: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  pitchCapability: {
    select: {
      status: true,
      place: {
        select: {
          id: true,
          countryCode: true,
          timezone: true,
          archivedAt: true,
          moderationStatus: true,
        },
      },
    },
  },
});

function toCalendarSource(
  row: Prisma.PitchResourceGetPayload<{ select: typeof sourceSelect }>,
): PitchCalendarSource {
  const { place, status } = row.pitchCapability;
  return {
    placeId: place.id,
    resourceId: row.id,
    resourceName: row.name,
    slotDurationMinutes: row.slotDurationMinutes,
    baseRateMinor: row.baseRateMinor,
    currency: isCashCurrency(row.currency) ? row.currency : null,
    countryCode: place.countryCode,
    resourceArchived: row.archivedAt !== null,
    pitchApproved:
      status === "APPROVED" && place.moderationStatus === "APPROVED" && place.archivedAt === null,
    timeZone: place.timezone,
    schedules: row.schedules,
    rateRules: row.rateRules,
  };
}

export class PrismaPitchCalendarRepository implements PitchCalendarRepository {
  constructor(private readonly db: PrismaClient) {}

  async readPublicCalendar(placeId: string, resourceId: string, range: PitchCalendarRange) {
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            archivedAt: null,
            pitchCapability: {
              placeId,
              kind: "PITCH",
              status: "APPROVED",
              place: { moderationStatus: "APPROVED", archivedAt: null },
            },
          },
          select: sourceSelect,
        });
        return row
          ? {
              source: toCalendarSource(row),
              conflicts: await this.listPublicCalendarConflicts(tx, resourceId, range),
            }
          : null;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async readOwnerCalendar(
    userId: string,
    placeId: string,
    resourceId: string,
    range: PitchCalendarRange,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            pitchCapability: {
              placeId,
              kind: "PITCH",
              place: { ownerships: { some: { userId, revokedAt: null } } },
            },
          },
          select: sourceSelect,
        });
        return row
          ? {
              source: toCalendarSource(row),
              events: await this.listCalendarEvents(tx, resourceId, range),
            }
          : null;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async listPublicCalendarConflicts(
    tx: Prisma.TransactionClient,
    resourceId: string,
    { startsAt, endsAt }: PitchCalendarRange,
  ) {
    const [bookings, blocks] = await Promise.all([
      tx.pitchBooking.findMany({
        where: {
          resourceId,
          status: "ACTIVE",
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
        orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
      }),
      tx.pitchScheduleBlock.findMany({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
        orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
      }),
    ]);
    return { bookings, blocks };
  }

  private async listCalendarEvents(
    tx: Prisma.TransactionClient,
    resourceId: string,
    { startsAt, endsAt }: PitchCalendarRange,
  ) {
    const [bookings, blocks] = await Promise.all([
      tx.pitchBooking.findMany({
        where: {
          resourceId,
          status: { in: ["ACTIVE", "COMPLETED"] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: {
          id: true,
          status: true,
          startsAt: true,
          endsAt: true,
          quotedPriceMinor: true,
          quotedCurrency: true,
          paymentStatus: true,
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      }),
      tx.pitchScheduleBlock.findMany({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { id: true, startsAt: true, endsAt: true, reason: true },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      }),
    ]);
    return {
      bookings: bookings.map((booking) => ({
        ...booking,
        status: booking.status as "ACTIVE" | "COMPLETED",
        quotedCurrency: booking.quotedCurrency as PitchRentalCurrency,
        paymentStatus: booking.paymentStatus,
      })),
      blocks,
    };
  }
}
