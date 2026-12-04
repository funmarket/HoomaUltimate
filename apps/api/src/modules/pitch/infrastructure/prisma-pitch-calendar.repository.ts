import type { PitchRentalCurrency } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { PitchCalendarRepository } from "../application/pitch-calendar.repository.js";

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

export class PrismaPitchCalendarRepository implements PitchCalendarRepository {
  constructor(private readonly db: PrismaClient) {}

  async listPublicCalendarConflicts(resourceId: string, startsAt: Date, endsAt: Date) {
    const [bookings, blocks] = await Promise.all([
      this.db.pitchBooking.findMany({
        where: {
          resourceId,
          status: "ACTIVE",
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
        orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
      }),
      this.db.pitchScheduleBlock.findMany({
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

  async findPublicCalendarSource(placeId: string, resourceId: string) {
    const row = await this.db.$transaction(
      (tx) =>
        tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            archivedAt: null,
            pitchCapability: {
              placeId,
              status: "APPROVED",
              place: { moderationStatus: "APPROVED", archivedAt: null },
            },
          },
          select: sourceSelect,
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!row) return null;
    const currency: PitchRentalCurrency | null = isCashCurrency(row.currency) ? row.currency : null;
    return {
      placeId: row.pitchCapability.place.id,
      resourceId: row.id,
      resourceName: row.name,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency,
      countryCode: row.pitchCapability.place.countryCode,
      resourceArchived: row.archivedAt !== null,
      pitchApproved: row.pitchCapability.status === "APPROVED",
      timeZone: row.pitchCapability.place.timezone,
      schedules: row.schedules,
      rateRules: row.rateRules,
    };
  }

  async findOwnerCalendarSource(userId: string, placeId: string, resourceId: string) {
    const row = await this.db.$transaction(
      (tx) =>
        tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            pitchCapability: {
              placeId,
              place: { ownerships: { some: { userId, revokedAt: null } } },
            },
          },
          select: sourceSelect,
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!row) return null;
    const approved =
      row.pitchCapability.status === "APPROVED" &&
      row.pitchCapability.place.moderationStatus === "APPROVED" &&
      row.pitchCapability.place.archivedAt === null;
    const currency: PitchRentalCurrency | null = isCashCurrency(row.currency) ? row.currency : null;
    return {
      placeId: row.pitchCapability.place.id,
      resourceId: row.id,
      resourceName: row.name,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency,
      countryCode: row.pitchCapability.place.countryCode,
      resourceArchived: row.archivedAt !== null,
      pitchApproved: approved,
      timeZone: row.pitchCapability.place.timezone,
      schedules: row.schedules,
      rateRules: row.rateRules,
    };
  }

  async listCalendarEvents(resourceId: string, startsAt: Date, endsAt: Date) {
    const [bookings, blocks] = await Promise.all([
      this.db.pitchBooking.findMany({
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
      this.db.pitchScheduleBlock.findMany({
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
