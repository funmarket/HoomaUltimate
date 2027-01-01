import type { Prisma } from "@hooma/database";

export async function writeVenueBookingNotification(
  tx: Prisma.TransactionClient,
  input: {
    recipientUserId: string;
    actorUserId: string;
    bookingId: string;
    revision: number;
    type: "VENUE_BOOKING_REQUESTED" | "VENUE_BOOKING_UPDATED";
  },
): Promise<void> {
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
}
