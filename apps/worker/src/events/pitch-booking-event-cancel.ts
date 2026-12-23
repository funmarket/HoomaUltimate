import { pitchBookingReleasedForPlayEventSchema } from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/**
 * Cancels the game opened on a Pitch reservation once that reservation is released (cancelled by the
 * customer or the venue, or closed as never confirmed). The Event owns its own state: this applies
 * the same effect as an organiser cancelling (status, pending invites) and tells every joined player
 * once, and cancels the Athletes Calendar entry a Founder made from the reservation. Idempotent: a missing link, or a game that is no longer published, is already done.
 *
 * The Worker is a separate deployable and cannot call API services, so each effect mirrors the
 * canonical owner operation exactly: Events `cancel` (lock, status, pending invites, link cleared),
 * Athletes Calendar `cancel` (`cancelledAt` where not yet cancelled) and the shared
 * `UserNotification` row with a per-recipient dedupe key.
 */
export function createPitchBookingEventCancelHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const { bookingId, cancelledAt } = pitchBookingReleasedForPlayEventSchema.parse(event.payload);
    const at = new Date(cancelledAt);
    // Athletes Calendar copies of this reservation (promoted proposals) end with it.
    const promoted = await database.pitchBookingShareTarget.findMany({
      where: { bookingId, promotedEntryId: { not: null } },
      select: { promotedEntryId: true },
    });
    await database.athletesCalendarEntry.updateMany({
      where: {
        id: { in: promoted.flatMap((row) => (row.promotedEntryId ? [row.promotedEntryId] : [])) },
        cancelledAt: null,
      },
      data: { cancelledAt: at },
    });
    await database.$transaction(async (tx) => {
      const linked = await tx.event.findUnique({
        where: { pitchBookingId: bookingId },
        select: { id: true },
      });
      if (!linked) return;
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Event" WHERE id = ${linked.id} FOR UPDATE`);
      const current = await tx.event.findUnique({
        where: { id: linked.id },
        select: {
          id: true,
          status: true,
          createdByUserId: true,
          pitchBookingId: true,
          officiatingMatch: { select: { kickedOffAt: true } },
        },
      });
      if (!current || current.pitchBookingId !== bookingId || current.status !== "PUBLISHED")
        return;
      if (current.officiatingMatch?.kickedOffAt) return;
      await tx.event.update({
        where: { id: current.id },
        data: { status: "CANCELLED", pitchBookingId: null },
      });
      await tx.eventPlayerInvite.updateMany({
        where: { eventId: current.id, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: at },
      });
      const rsvps = await tx.eventRsvp.findMany({
        where: { eventId: current.id, status: { in: ["CONFIRMED", "WAITLISTED"] } },
        select: { userId: true },
      });
      for (const rsvp of rsvps) {
        if (rsvp.userId === current.createdByUserId) continue;
        const dedupeKey = `event-cancelled-pitch-booking:${current.id}:${rsvp.userId}`;
        await tx.userNotification.upsert({
          where: { dedupeKey },
          create: {
            recipientUserId: rsvp.userId,
            actorUserId: current.createdByUserId,
            type: "EVENT_CANCELLED_PITCH_BOOKING",
            contextType: "EVENT",
            contextId: current.id,
            dedupeKey,
            createdAt: at,
          },
          update: {},
        });
      }
    });
  };
}
