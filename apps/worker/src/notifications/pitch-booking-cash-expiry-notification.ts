import { pitchBookingCashExpiredEventSchema } from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createPitchBookingCashExpiryNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingCashExpiredEventSchema.parse(event.payload);
    const dedupeKey = `pitch-booking-cash-expired:${payload.bookingId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: payload.recipientUserId,
        actorUserId: null,
        type: "PITCH_BOOKING_CANCELLED",
        contextType: "PITCH_BOOKING",
        contextId: payload.bookingId,
        dedupeKey,
        createdAt: new Date(payload.expiredAt),
      },
      update: {},
    });
  };
}
