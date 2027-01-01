import { venueGymAccess } from "@hooma/contracts/venues";
import type {
  VenueAvailabilityQuery,
  VenueListing,
  VenueOption,
  VenueResource,
  VenueSlot,
} from "@hooma/contracts/venues";
import {
  expandPitchScheduleInterval,
  pitchIntervalsOverlap,
  pitchVenueDateTimeFromInstant,
} from "@hooma/domain/pitch";
import { VenueError } from "./venue-error.js";

const minuteMs = 60_000;
const dayMs = 1440 * minuteMs;
const bookingHorizonDays = 366;

export interface VenueConflict {
  listingId: string;
  startsAt: Date;
  endsAt: Date;
  quantity: number;
  details: unknown;
}

export interface VenueSlotCandidate {
  startsAt: Date;
  endsAt: Date;
}

export interface VenueOptionFacts {
  option: VenueOption;
  resource: VenueResource;
  resourceKey: string;
  listingId: string;
  /** Students who book the same group lesson take seats in one session. */
  sharedSession: boolean;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

type HourWindow = Omit<VenueListing["schedules"][number], "weekday">;

function openingHours(listing: VenueListing, resourceId: string, date: string) {
  if (listing.blackoutDates.includes(date)) return [];
  const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  return listing.schedules.filter(
    (rule) =>
      rule.resourceId === resourceId &&
      rule.weekday === weekday &&
      (!rule.fromDate || rule.fromDate <= date) &&
      (!rule.throughDate || rule.throughDate >= date),
  );
}

/** Whether the space is inside its published hours at this moment. */
export function venueOpenAt(listing: VenueListing, resourceId: string, instant: Date): boolean {
  const local = listing.timezone && pitchVenueDateTimeFromInstant(instant, listing.timezone);
  return Boolean(
    local &&
    openingHours(listing, resourceId, local.date).some(
      ({ startMinute, endMinute }) => startMinute <= local.minute && local.minute < endMinute,
    ),
  );
}

export function venueResourceKey(listing: VenueListing, resourceId: string) {
  return listing.placeId
    ? `venue-place:${listing.placeId}:${resourceId}`
    : JSON.stringify(["listing", listing.id, resourceId]);
}

export function venueOptionFacts(listing: VenueListing, optionId: string): VenueOptionFacts {
  const option = listing.options.find(({ id }) => id === optionId);
  const resource = listing.resources.find(({ id }) => id === option?.resourceId);
  if (!option || !resource)
    throw new VenueError(404, "VENUE_OPTION_NOT_FOUND", "Booking option not found");
  const resourceKey = venueResourceKey(listing, resource.id);
  const sharedSession =
    listing.kind === "CLASS" &&
    option.rateBasis === "PERSON" &&
    listing.attributes["class-format"] !== "Private 1-on-1";
  return { option, resource, resourceKey, listingId: listing.id, sharedSession };
}

function hasFixedStart(listing: VenueListing) {
  const scheduleType = listing.attributes["schedule-type"];
  return (
    listing.kind === "CLASS" &&
    (scheduleType === "Recurring weekly" || scheduleType === "One-off event")
  );
}

/** Whether the listing still offers a time that is already booked. */
export function venueOpenDuring(
  listing: VenueListing,
  facts: VenueOptionFacts,
  booking: VenueSlotCandidate & { units: number },
): boolean {
  const local =
    listing.timezone && pitchVenueDateTimeFromInstant(booking.startsAt, listing.timezone);
  if (!local) return false;
  const { option, resource } = facts;
  if (hasFixedStart(listing)) {
    const sold = { ...option, minQuantity: 1, maxUnits: booking.units };
    const selection = { optionId: option.id, date: local.date, units: booking.units, quantity: 1 };
    const justBefore = new Date(booking.startsAt.getTime() - 1);
    return candidateVenueSlots(listing, { ...facts, option: sold }, selection, justBefore).some(
      ({ startsAt }) => startsAt.getTime() === booking.startsAt.getTime(),
    );
  }
  if (option.unit === "SESSION") {
    const minutes = option.durationMinutes * booking.units;
    return openingHours(listing, resource.id, local.date).some(
      ({ startMinute, endMinute }) =>
        startMinute <= local.minute && local.minute + minutes <= endMinute,
    );
  }
  const days = (option.durationMinutes * booking.units) / 1440;
  return (
    venueOpenAt(listing, resource.id, booking.startsAt) &&
    Array.from({ length: days }, (_, offset) => addDays(local.date, offset)).every(
      (date) => openingHours(listing, resource.id, date).length > 0,
    )
  );
}

export function candidateVenueSlots(
  listing: VenueListing,
  facts: VenueOptionFacts,
  selection: VenueAvailabilityQuery,
  now: Date,
): VenueSlotCandidate[] {
  const { date, units, quantity } = selection;
  if (!listing.timezone) return [];
  const timeZone = listing.timezone;
  const { option, resource } = facts;
  if (units > option.maxUnits || quantity < option.minQuantity || quantity > option.maxQuantity) {
    throw new VenueError(
      400,
      "VENUE_INVALID_QUANTITY",
      "Choose a supported number of units and participants",
    );
  }
  const requestedDate = Date.parse(date);
  if (
    requestedDate < now.getTime() - 2 * dayMs ||
    requestedDate > now.getTime() + bookingHorizonDays * dayMs
  ) {
    return [];
  }

  const duration = option.durationMinutes * units;
  let windows: HourWindow[] = openingHours(listing, resource.id, date);
  if (hasFixedStart(listing)) {
    const first = listing.attributes["class-start-date"];
    const time = listing.attributes["class-start-time"];
    if (typeof first !== "string" || typeof time !== "string" || date < first) return [];
    if (
      listing.attributes["schedule-type"] === "One-off event"
        ? date !== first
        : (Date.parse(date) - Date.parse(first)) % (7 * dayMs) !== 0
    )
      return [];
    const [hour, minute] = time.split(":").map(Number);
    if (hour === undefined || minute === undefined) return [];
    const startMinute = hour * 60 + minute;
    windows = windows
      .filter(
        (row) =>
          row.startMinute <= startMinute &&
          (option.unit === "SESSION"
            ? startMinute + duration <= row.endMinute
            : startMinute < row.endMinute),
      )
      .map((row) => ({
        ...row,
        startMinute,
        endMinute: option.unit === "SESSION" ? startMinute + duration : row.endMinute,
        cadenceMinutes: option.unit === "SESSION" ? duration : row.cadenceMinutes,
      }));
  }
  const candidates = new Map<string, VenueSlotCandidate>();

  for (const window of windows) {
    if (option.unit !== "SESSION") {
      const isOvernight = option.unit === "NIGHT" || option.unit === "CAMP";
      const days = duration / 1440;
      if (
        isOvernight &&
        Array.from(
          { length: days },
          (_, offset) => openingHours(listing, resource.id, addDays(date, offset)).length,
        ).some((count) => !count)
      )
        continue;

      const start = expandPitchScheduleInterval({
        venueDate: date,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        timeZone,
      })?.startsAt;
      if (!start || start <= now) continue;
      // Whole-day products preserve their local start time across daylight-saving changes.
      const end =
        duration % 1440 === 0
          ? expandPitchScheduleInterval({
              venueDate: addDays(date, days),
              startMinute: window.startMinute,
              endMinute: window.startMinute + 1,
              timeZone,
            })?.startsAt
          : new Date(start.getTime() + duration * minuteMs);
      if (end && end > start) candidates.set(start.toISOString(), { startsAt: start, endsAt: end });
      continue;
    }

    const interval = expandPitchScheduleInterval({
      venueDate: date,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      timeZone,
    });
    if (!interval) continue;
    const cadence = window.cadenceMinutes ?? option.durationMinutes;
    for (
      let minute = window.startMinute;
      minute + duration <= window.endMinute;
      minute += cadence
    ) {
      const candidate = expandPitchScheduleInterval({
        venueDate: date,
        startMinute: minute,
        endMinute: minute + duration,
        timeZone,
      });
      if (!candidate || candidate.startsAt <= now) continue;
      const endsAt = new Date(candidate.startsAt.getTime() + duration * minuteMs);
      if (endsAt <= interval.endsAt && endsAt <= candidate.endsAt) {
        candidates.set(candidate.startsAt.toISOString(), { startsAt: candidate.startsAt, endsAt });
      }
    }
  }
  return [...candidates.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

function capacityFacts(conflict: VenueConflict) {
  const details = conflict.details as { exclusive?: boolean; resourceCapacity?: number } | null;
  return { exclusive: details?.exclusive ?? true, capacity: details?.resourceCapacity ?? 0 };
}

export function venueSlotAvailable(
  slot: VenueSlotCandidate,
  facts: VenueOptionFacts,
  quantity: number,
  conflicts: VenueConflict[],
): boolean {
  // A membership grants access during its term; it does not reserve a physical room
  // continuously. Only actual timed rentals and lessons compete for room capacity.
  if (venueGymAccess(facts.option.unit)) return quantity <= facts.resource.capacity;
  const overlapping = conflicts.filter(
    (booking) =>
      (booking.details as { credit?: { kind?: string } } | null)?.credit?.kind !== "GYM_ACCESS" &&
      pitchIntervalsOverlap(slot.startsAt, slot.endsAt, booking.startsAt, booking.endsAt),
  );
  if (!overlapping.length) return quantity <= facts.resource.capacity;
  const sameLesson = (booking: VenueConflict) =>
    facts.sharedSession &&
    booking.listingId === facts.listingId &&
    (booking.details as { optionId?: string } | null)?.optionId === facts.option.id &&
    booking.startsAt.getTime() === slot.startsAt.getTime() &&
    booking.endsAt.getTime() === slot.endsAt.getTime();
  if (
    overlapping.some(
      (booking) =>
        (facts.resource.exclusive || capacityFacts(booking).exclusive) && !sameLesson(booking),
    )
  )
    return false;

  // Compute the occupied seats at each change inside the proposed interval. A capacity reduction
  // from another listing cannot be bypassed by booking the same physical resource there.
  const points = [slot.startsAt, ...overlapping.map((booking) => booking.startsAt)].filter(
    (point) => point >= slot.startsAt && point < slot.endsAt,
  );
  return points.every((point) => {
    const active = overlapping.filter(
      (booking) => booking.startsAt <= point && booking.endsAt > point,
    );
    const capacity = Math.min(
      facts.resource.capacity,
      ...active.map((booking) => capacityFacts(booking).capacity),
    );
    return active.reduce((seats, booking) => seats + booking.quantity, quantity) <= capacity;
  });
}

export function toVenueSlot(slot: VenueSlotCandidate, available: boolean): VenueSlot {
  return { startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), available };
}
