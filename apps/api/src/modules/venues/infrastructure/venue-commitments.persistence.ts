import type { Prisma } from "@hooma/database";
import { venueGymAccess, type VenueListing } from "@hooma/contracts/venues";
import { venueResourceKey } from "../domain/venue-availability.js";
import { VenueError } from "../domain/venue-error.js";
import {
  venueHonoursBooking,
  venueHonoursPack,
  venueResourceFits,
  type VenueCommitment,
} from "../domain/venue-listing-edit-policy.js";
import { holdingVenueBooking } from "./venue-booking-holds.persistence.js";
import type { BookingFacts } from "./venue-bookings.persistence.js";

async function upcomingBookings(
  tx: Prisma.TransactionClient,
  where: Prisma.VenueBookingWhereInput,
  now: Date,
): Promise<VenueCommitment[]> {
  const rows = await tx.venueBooking.findMany({
    where: { AND: [where, holdingVenueBooking(now)], endsAt: { gt: now } },
    select: {
      listingId: true,
      resourceKey: true,
      startsAt: true,
      endsAt: true,
      quantity: true,
      details: true,
    },
  });
  return rows.map(({ details, ...row }) => {
    const { optionId, units } = details as unknown as BookingFacts;
    return { ...row, optionId, units };
  });
}

async function unspentPacks(tx: Prisma.TransactionClient, listingId: string, now: Date) {
  const rows = await tx.venueBooking.findMany({
    where: {
      listingId,
      status: "CONFIRMED",
      creditSourceId: null,
      details: { path: ["credit", "kind"], equals: "CLASS_PACK" },
    },
    select: {
      resourceKey: true,
      details: true,
      _count: { select: { creditBookings: { where: holdingVenueBooking(now) } } },
    },
  });
  return rows.flatMap(({ resourceKey, details, _count }) => {
    const { credit, optionId, guestAnswers } = details as unknown as BookingFacts;
    return (credit?.limit ?? 0) > 1 + _count.creditBookings
      ? [{ resourceKey, optionId, guestAnswers: guestAnswers ?? [] }]
      : [];
  });
}

async function resizedResourcesFit(
  tx: Prisma.TransactionClient,
  current: VenueListing,
  next: VenueListing,
  now: Date,
) {
  for (const resource of next.resources) {
    const before = current.resources.find(({ id }) => id === resource.id);
    if (before?.capacity === resource.capacity && before.exclusive === resource.exclusive) continue;
    const resourceKey = venueResourceKey(next, resource.id);
    const seated = await upcomingBookings(tx, { resourceKey }, now);
    if (!venueResourceFits(resource, seated)) return false;
  }
  return true;
}

/** Refuses an edit that would leave a booked customer without what they booked. */
export async function requireHonouredCommitments(
  tx: Prisma.TransactionClient,
  current: VenueListing,
  next: VenueListing,
  now: Date,
) {
  const listingId = current.id;
  const bookings = await upcomingBookings(tx, { listingId }, now);
  const packs = await unspentPacks(tx, listingId, now);
  const honoured =
    bookings.every((booking) => venueHonoursBooking(current, next, booking)) &&
    packs.every((pack) => venueHonoursPack(current, next, pack)) &&
    (await resizedResourcesFit(tx, current, next, now));
  if (!honoured)
    throw new VenueError(
      409,
      "VENUE_ACTIVE_BOOKINGS",
      "This change would affect a customer's booking. Keep what they booked, or cancel it first",
    );
}
