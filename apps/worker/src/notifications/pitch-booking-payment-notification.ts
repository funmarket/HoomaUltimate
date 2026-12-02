import { pitchBookingPaymentConfirmedEventSchema } from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createPitchBookingPaymentNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingPaymentConfirmedEventSchema.parse(event.payload);
    const dedupeKey = `pitch-booking-payment-confirmed:${payload.bookingId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: payload.recipientUserId,
        actorUserId: payload.actorUserId,
        type: "PITCH_BOOKING_PAYMENT_CONFIRMED",
        contextType: "PITCH_BOOKING",
        contextId: payload.bookingId,
        dedupeKey,
        createdAt: new Date(payload.confirmedAt),
      },
      update: {},
    });
  };
}
