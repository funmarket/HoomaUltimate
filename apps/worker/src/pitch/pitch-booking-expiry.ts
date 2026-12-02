import {
  PITCH_BOOKING_CASH_EXPIRED_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import { isPitchCashBookingExpired } from "@hooma/domain";

export interface PitchBookingExpiryResult {
  readonly expiredBookings: number;
}

export async function expireDuePitchCashBookings(
  database: PrismaClient,
  now = new Date(),
): Promise<PitchBookingExpiryResult> {
  if (!Number.isFinite(now.getTime()))
    throw new RangeError("Pitch Cash expiry requires a valid instant");

  const candidates = await database.pitchBooking.findMany({
    where: {
      status: "ACTIVE",
      paymentMethod: "CASH",
      paymentStatus: "UNPAID",
      startsAt: { lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
    },
    select: { id: true, resourceId: true },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 500,
  });

  let expiredBookings = 0;
  for (const candidate of candidates) {
    const expired = await database.$transaction(async (tx) => {
      const lockedResource = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "PitchResource" WHERE "id" = ${candidate.resourceId} FOR UPDATE
      `);
      if (!lockedResource.length) return false;

      const booking = await tx.pitchBooking.findUnique({
        where: { id: candidate.id },
        select: {
          id: true,
          resourceId: true,
          bookedByUserId: true,
          startsAt: true,
          endsAt: true,
          paymentMethod: true,
          paymentStatus: true,
          status: true,
          resource: { select: { pitchCapability: { select: { placeId: true } } } },
        },
      });
      if (
        !booking ||
        !isPitchCashBookingExpired(
          booking.paymentMethod,
          booking.paymentStatus,
          booking.status,
          booking.startsAt,
          now,
        )
      ) {
        return false;
      }

      const changed = await tx.pitchBooking.updateMany({
        where: {
          id: booking.id,
          status: "ACTIVE",
          paymentMethod: "CASH",
          paymentStatus: "UNPAID",
        },
        data: {
          status: "CANCELLED",
          cancelReason: "CASH_PAYMENT_DEADLINE",
          cancelledAt: now,
        },
      });
      if (changed.count !== 1) return false;

      await tx.auditLog.create({
        data: {
          actorUserId: null,
          action: "PITCH_BOOKING_CASH_EXPIRED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: {
            resourceId: booking.resourceId,
            paymentMethod: "CASH",
            previousStatus: "ACTIVE",
            status: "CANCELLED",
            paymentStatus: "UNPAID",
            deadlineAt: new Date(booking.startsAt.getTime() - 24 * 60 * 60 * 1000).toISOString(),
            cancelledAt: now.toISOString(),
          },
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_BOOKING_CASH_EXPIRED_TOPIC,
          aggregateType: "PitchBooking",
          aggregateId: booking.id,
          payload: {
            recipientUserId: booking.bookedByUserId,
            bookingId: booking.id,
            expiredAt: now.toISOString(),
          },
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_SLOT_RELEASED_TOPIC,
          aggregateType: "PitchResource",
          aggregateId: booking.resourceId,
          payload: {
            resourceId: booking.resourceId,
            placeId: booking.resource.pitchCapability.placeId,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
            availableAt: now.toISOString(),
          },
        },
      });
      return true;
    });
    if (expired) expiredBookings += 1;
  }

  return { expiredBookings };
}
