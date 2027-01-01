import type { VenueBookingNotificationWriter } from "../boundary/venue-booking-notifications.js";

export const writeVenueBookingNotification: VenueBookingNotificationWriter = async (tx, input) => {
  if (input.actorUserId === input.recipientUserId) return;
  await tx.userNotification.createMany({
    data: [
      {
        recipientUserId: input.recipientUserId,
        actorUserId: input.actorUserId,
        contextType: "VENUE_BOOKING",
        contextId: input.bookingId,
        type: input.type,
        dedupeKey: [
          "venue-booking",
          input.bookingId,
          input.revision,
          input.type,
          input.recipientUserId,
        ].join(":"),
      },
    ],
    skipDuplicates: true,
  });
};
