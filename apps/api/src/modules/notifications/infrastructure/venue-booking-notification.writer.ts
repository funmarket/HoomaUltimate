import type { VenueBookingNotificationWriter } from "../boundary/venue-booking-notifications.js";

export const writeVenueBookingNotification: VenueBookingNotificationWriter = async (tx, input) => {
  if (input.actorUserId === input.recipientUserId) return;
  const context =
    "listingId" in input
      ? { type: "VENUE_LISTING" as const, id: input.listingId, key: "venue-listing" }
      : { type: "VENUE_BOOKING" as const, id: input.bookingId, key: "venue-booking" };
  await tx.userNotification.createMany({
    data: [
      {
        recipientUserId: input.recipientUserId,
        actorUserId: input.actorUserId,
        contextType: context.type,
        contextId: context.id,
        type: input.type,
        dedupeKey: [
          context.key,
          context.id,
          input.revision,
          input.type,
          input.recipientUserId,
        ].join(":"),
      },
    ],
    skipDuplicates: true,
  });
};
