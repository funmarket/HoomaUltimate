import {
  venueGuestAnswerSnapshot,
  venueGuestQuestions,
  venueGymAccess,
  type VenueGuestAnswer,
  type VenueListing,
  type VenueResource,
} from "@hooma/contracts/venues";
import { pitchIntervalsOverlap } from "@hooma/domain/pitch";
import { venueOpenDuring, venueOptionFacts } from "./venue-availability.js";

export interface VenueCommitment {
  listingId: string;
  resourceKey: string;
  optionId: string;
  startsAt: Date;
  endsAt: Date;
  quantity: number;
  units: number;
}

export interface VenuePackCommitment {
  resourceKey: string;
  optionId: string;
  guestAnswers: VenueGuestAnswer[];
}

const location = ({ delivery, standaloneLocation }: VenueListing) =>
  JSON.stringify([
    delivery ?? null,
    standaloneLocation?.countryCode ?? null,
    standaloneLocation?.city ?? null,
    standaloneLocation?.timezone ?? null,
  ]);

const openingHours = ({ schedules, blackoutDates, attributes }: VenueListing) =>
  JSON.stringify([
    schedules,
    blackoutDates,
    attributes["schedule-type"] ?? null,
    attributes["class-start-date"] ?? null,
    attributes["class-start-time"] ?? null,
  ]);

/** The same activity, in the same place and space, sold as the same kind of session. */
function keepsOffer(
  current: VenueListing,
  next: VenueListing,
  sold: { resourceKey: string; optionId: string },
) {
  const before = current.options.find(({ id }) => id === sold.optionId);
  const after = next.options.find(({ id }) => id === sold.optionId);
  return Boolean(
    before &&
    after &&
    current.activityId === next.activityId &&
    location(current) === location(next) &&
    before.unit === after.unit &&
    before.durationMinutes === after.durationMinutes &&
    venueOptionFacts(next, sold.optionId).resourceKey === sold.resourceKey,
  );
}

/**
 * Price, wording, extras, payment and free dates can change at any time: a booking keeps the terms
 * it was made with. An edit is refused only when it would leave a booked customer without the
 * place, session or opening hours they booked.
 */
export function venueHonoursBooking(
  current: VenueListing,
  next: VenueListing,
  booking: VenueCommitment,
) {
  if (!keepsOffer(current, next, booking)) return false;
  const facts = venueOptionFacts(next, booking.optionId);
  if (venueGymAccess(facts.option.unit)) return true;
  return openingHours(current) === openingHours(next) || venueOpenDuring(next, facts, booking);
}

/** Whether a resized space still fits everyone already booked into it, across its listings. */
export function venueResourceFits(resource: VenueResource, bookings: VenueCommitment[]) {
  return bookings.every((booking) => {
    const together = bookings.filter((other) =>
      pitchIntervalsOverlap(booking.startsAt, booking.endsAt, other.startsAt, other.endsAt),
    );
    const sameSession = together.every(
      (other) =>
        other.listingId === booking.listingId &&
        other.optionId === booking.optionId &&
        other.startsAt.getTime() === booking.startsAt.getTime() &&
        other.endsAt.getTime() === booking.endsAt.getTime(),
    );
    const seats = together
      .filter(({ startsAt, endsAt }) => startsAt <= booking.startsAt && endsAt > booking.startsAt)
      .reduce((sum, { quantity }) => sum + quantity, 0);
    return seats <= resource.capacity && (!resource.exclusive || sameSession);
  });
}

/** Unused pack sessions must stay bookable with the answers the customer already gave. */
export function venueHonoursPack(
  current: VenueListing,
  next: VenueListing,
  pack: VenuePackCommitment,
) {
  if (!keepsOffer(current, next, pack)) return false;
  const { session, equipment } = venueGuestQuestions(next, []);
  const needed = new Set([...session, ...equipment].map(({ id }) => id));
  const answers = Object.fromEntries(
    pack.guestAnswers.filter(({ id }) => needed.has(id)).map(({ id, value }) => [id, value]),
  );
  return venueGuestAnswerSnapshot(next, [], answers) !== null;
}
