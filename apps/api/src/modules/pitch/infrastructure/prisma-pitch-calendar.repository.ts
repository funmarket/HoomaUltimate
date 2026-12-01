import type { PitchRentalCurrency } from "@hooma/contracts/pitch";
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
  pitchCapability: {
    select: {
      status: true,
      place: {
        select: {
          timezone: true,
          archivedAt: true,
          moderationStatus: true,
          ownerships: { where: { revokedAt: null }, select: { userId: true } },
        },
      },
    },
  },
});

export class PrismaPitchCalendarRepository implements PitchCalendarRepository {
  constructor(private readonly db: PrismaClient) {}

  async findOwnerCalendarSource(userId: string, placeId: string, resourceId: string) {
    const row = await this.db.pitchResource.findFirst({
      where: {
        id: resourceId,
        pitchCapability: {
          placeId,
          place: { ownerships: { some: { userId, revokedAt: null } } },
        },
      },
      select: sourceSelect,
    });
    if (!row) return null;
    const approved =
      row.pitchCapability.status === "APPROVED" &&
      row.pitchCapability.place.moderationStatus === "APPROVED" &&
      row.pitchCapability.place.archivedAt === null;
    const currency =
      row.currency === "TND" || row.currency === "EUR" || row.currency === "USD"
        ? (row.currency as PitchRentalCurrency)
        : null;
    return {
      resourceId: row.id,
      resourceName: row.name,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency,
      resourceArchived: row.archivedAt !== null,
      pitchApproved: approved,
      timeZone: row.pitchCapability.place.timezone,
      schedules: row.schedules,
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
