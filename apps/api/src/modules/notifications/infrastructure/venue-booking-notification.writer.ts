import {
  VENUE_MATCH_INVITATION_LIMIT,
  type VenueBookingNotificationWriter,
} from "../boundary/venue-booking-notifications.js";

export const writeVenueBookingNotification: VenueBookingNotificationWriter = async (tx, input) => {
  if (input.actorUserId === input.recipientUserId) return;
  const context =
    "listingId" in input
      ? { type: "VENUE_LISTING" as const, id: input.listingId, key: "venue-listing" }
      : { type: "VENUE_BOOKING" as const, id: input.bookingId, key: "venue-booking" };
  const invitation = input.type === "VENUE_OPEN_MATCH_INVITED";
  if (invitation) {
    // The caller holds the booking lock, so this count cannot be passed by a concurrent invite.
    const sent = await tx.userNotification.count({
      where: { contextType: context.type, contextId: context.id, type: input.type },
    });
    if (sent >= VENUE_MATCH_INVITATION_LIMIT) return "LIMIT";
  }
  const { count } = await tx.userNotification.createMany({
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
  if (invitation && !count) return "DUPLICATE";
};
