import type { Prisma } from "@hooma/database";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";

/**
 * Who takes part in one booking's Whistle right now: the booker, and whoever manages the venue at
 * this moment. Sending and notification delivery both ask here, inside their own transaction.
 */
export async function venueBookingWhistleParties(
  tx: Prisma.TransactionClient,
  places: Pick<VenuePlacesReader, "activeOwnerIds">,
  bookingId: string,
  now: Date,
) {
  const booking = await tx.venueBooking.findUnique({
    where: { id: bookingId },
    select: {
      userId: true,
      status: true,
      endsAt: true,
      listingId: true,
      listing: { select: { kind: true, placeId: true, publisherUserId: true } },
    },
  });
  if (!booking) return null;
  const { listing } = booking;
  return {
    listingId: booking.listingId,
    bookerId: booking.userId,
    managerIds:
      listing.kind === "CLASS" || !listing.placeId
        ? [listing.publisherUserId]
        : await places.activeOwnerIds(tx, listing.placeId),
    live: (booking.status === "PENDING" || booking.status === "CONFIRMED") && booking.endsAt > now,
  };
}
