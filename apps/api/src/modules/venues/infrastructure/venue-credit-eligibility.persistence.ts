import type { Prisma } from "@hooma/database";
import { venueCreditSummary } from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { VenueError } from "../domain/venue-error.js";
import { venueOptionFacts } from "../domain/venue-availability.js";
import type { BookingFacts } from "./venue-bookings.persistence.js";
import { holdingVenueBooking } from "./venue-booking-holds.persistence.js";
import { projectVenueListings, publicVenueWhere } from "./venue-listings.persistence.js";

export async function classCreditSource(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  now: Date,
) {
  const row = await tx.venueBooking.findFirst({
    where: { id, userId, creditSourceId: null },
    include: {
      listing: true,
      _count: {
        select: {
          creditBookings: { where: holdingVenueBooking(now) },
        },
      },
    },
  });
  const details = row?.details as unknown as BookingFacts | undefined;
  if (!row || !details || details.credit?.kind !== "CLASS_PACK")
    throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Class pack not found");
  const summary = venueCreditSummary(details.credit, 1 + row._count.creditBookings);
  if (row.status !== "CONFIRMED" || !summary.remaining)
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "No confirmed class credits remain");
  // Unlisting blocks discovery, not authorized fulfilment of existing purchases.
  const eligible = await tx.venueListing.count({
    where: { id: row.listingId, OR: publicVenueWhere(places).OR ?? [] },
  });
  if (!eligible)
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Venue unavailable for this pack");
  const [listing] = await projectVenueListings(tx, places, [row.listing], false);
  const facts = venueOptionFacts(listing!, details.optionId);
  if (
    facts.resourceKey !== row.resourceKey ||
    facts.option.unit !== "SESSION" ||
    facts.option.durationMinutes !== details.packSessionMinutes
  )
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Original pack session changed");
  return { row, listing: listing!, facts, details };
}
