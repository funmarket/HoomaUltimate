import type { Prisma } from "@hooma/database";
import type { VenueGymVisitInput } from "@hooma/contracts/venues";
import { pitchVenueDateTimeFromInstant } from "@hooma/domain/pitch";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { venueOpenAt } from "../domain/venue-availability.js";
import { VenueError } from "../domain/venue-error.js";
import {
  bookingRequestsInclude,
  bookingSummary,
  type BookingFacts,
} from "./venue-bookings.persistence.js";
import { managedVenueWhere, projectVenueListings } from "./venue-listings.persistence.js";
import { lockVenueWriting } from "./venue-management.persistence.js";

export async function recordGymVisit(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  actorUserId: string,
  id: string,
  input: VenueGymVisitInput,
  now: Date,
) {
  const ref = await tx.venueBooking.findUnique({ where: { id }, select: { listingId: true } });
  if (!ref) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  const listingRow = await lockVenueWriting(tx, places, ref.listingId);
  const owner = await tx.venueListing.count({
    where: { id: listingRow.id, AND: [managedVenueWhere(places, actorUserId)] },
  });
  if (!owner) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  const row = await tx.venueBooking.findUniqueOrThrow({
    where: { id },
    include: bookingRequestsInclude(now),
  });
  const prior = await tx.venueGymVisit.findUnique({
    where: { bookingId_idempotencyKey: { bookingId: id, idempotencyKey: input.idempotencyKey } },
  });
  if (prior) return bookingSummary(row, now);
  const facts = row.details as unknown as BookingFacts;
  const credit = facts.credit;
  if (
    row.revision !== input.revision ||
    row.status !== "CONFIRMED" ||
    credit?.kind !== "GYM_ACCESS" ||
    now < row.startsAt ||
    now >= row.endsAt ||
    (credit.limit !== null && row._count.gymVisits >= credit.limit)
  )
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Pass is not valid or no visits remain");
  const [listing] = await projectVenueListings(tx, places, [listingRow], false);
  const option = listing?.options.find(({ id }) => id === facts.optionId);
  const minute = pitchVenueDateTimeFromInstant(now, facts.timezone)?.minute ?? 0;
  const open = option && venueOpenAt(listing!, option.resourceId, now);
  const accessMinute = (value: string) =>
    Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  if (
    !open ||
    (credit.accessFrom && minute < accessMinute(credit.accessFrom)) ||
    (credit.accessUntil && minute >= accessMinute(credit.accessUntil))
  )
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Pass is outside its access hours");
  await tx.venueGymVisit.create({
    data: { bookingId: id, actorUserId, idempotencyKey: input.idempotencyKey, checkedInAt: now },
  });
  return bookingSummary(
    await tx.venueBooking.update({
      where: { id },
      data: { revision: { increment: 1 } },
      include: bookingRequestsInclude(now),
    }),
    now,
  );
}
