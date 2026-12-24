import { lockPitchResourceRow, type PrismaClient } from "@hooma/database";
import { PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC } from "@hooma/contracts/pitch";
import { pitchBookingClosureAfterEnd } from "@hooma/domain/pitch";

export interface PitchBookingCloseResult {
  readonly completedBookings: number;
  readonly unconfirmedClosedBookings: number;
}

/**
 * Past-game closure. A future reservation is never released here (the venue owner or the customer
 * does that). Once the game has ended, a confirmed reservation completes and an unconfirmed one
 * closes as "venue never confirmed". Idempotent and safe after worker downtime.
 */
export async function closeEndedPitchBookings(
  database: PrismaClient,
  now = new Date(),
): Promise<PitchBookingCloseResult> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Pitch booking closure requires a valid instant");
  }
  const candidates = await database.pitchBooking.findMany({
    where: { status: "ACTIVE", endsAt: { lte: now } },
    select: { id: true, resourceId: true },
    orderBy: [{ endsAt: "asc" }, { id: "asc" }],
    take: 500,
  });

  let completedBookings = 0;
  let unconfirmedClosedBookings = 0;
  for (const candidate of candidates) {
    await database.$transaction(async (tx) => {
      if (!(await lockPitchResourceRow(tx, candidate.resourceId))) return;
      const booking = await tx.pitchBooking.findUnique({
        where: { id: candidate.id },
        select: {
          id: true,
          status: true,
          startsAt: true,
          endsAt: true,
          confirmedAt: true,
          noShowAt: true,
        },
      });
      if (!booking) return;
      const closure = pitchBookingClosureAfterEnd(booking, now);
      if (!closure) return;
      const data =
        closure.status === "COMPLETED"
          ? { status: "COMPLETED" as const, completedAt: now }
          : { status: "CANCELLED" as const, cancelReason: closure.cancelReason, cancelledAt: now };
      const changed = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: "ACTIVE" },
        data,
      });
      if (changed.count !== 1) return;
      await tx.auditLog.create({
        data: {
          actorUserId: null,
          action:
            closure.status === "COMPLETED"
              ? "PITCH_BOOKING_COMPLETED"
              : "PITCH_BOOKING_CLOSED_NOT_CONFIRMED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: {
            previousStatus: "ACTIVE",
            status: closure.status,
            closedAt: now.toISOString(),
          },
        },
      });
      if (closure.status === "CANCELLED") {
        await tx.outboxEvent.create({
          data: {
            topic: PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
            aggregateType: "PitchBooking",
            aggregateId: booking.id,
            payload: { bookingId: booking.id, cancelledAt: now.toISOString() },
          },
        });
      }
      if (closure.status === "COMPLETED") completedBookings += 1;
      else unconfirmedClosedBookings += 1;
    });
  }
  return { completedBookings, unconfirmedClosedBookings };
}
