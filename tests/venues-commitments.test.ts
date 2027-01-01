import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  canCancelVenueBooking,
  venueGuestQuestions,
  venueBookingStatusAt,
  venueRequestExpiry,
  type VenueListing,
} from "@hooma/contracts/venues";
import {
  candidateVenueSlots,
  venueOpenAt,
  venueOptionFacts,
  venueSlotAvailable,
} from "../apps/api/src/modules/venues/domain/venue-availability.js";
import {
  requireVenueRequestAllowance,
  venueBookingTarget,
} from "../apps/api/src/modules/venues/domain/venue-booking-policy.js";
import { nextVenueHostApproval } from "../apps/api/src/modules/venues/domain/venue-host-policy.js";
import {
  venueHonoursBooking,
  venueHonoursPack,
  venueResourceFits,
} from "../apps/api/src/modules/venues/domain/venue-listing-edit-policy.js";
import { venueExtensionTerms } from "../apps/api/src/modules/venues/domain/venue-pricing.js";

const base: VenueListing = {
  id: "listing",
  revision: 1,
  place: null,
  timezone: "Africa/Tunis",
  hostApproval: null,
  kind: "RENTAL",
  placeId: "place",
  title: "Padel",
  description: "",
  activityId: "rental-padel",
  attributes: {},
  amenities: [],
  published: true,
  currency: "TND",
  paymentMethods: ["CASH"],
  instructions: "",
  blackoutDates: [],
  resources: [{ id: "court", name: "Court", capacity: 4, exclusive: true }],
  schedules: Array.from({ length: 7 }, (_, weekday) => ({
    resourceId: "court",
    weekday,
    startMinute: 540,
    endMinute: 1080,
  })),
  options: [
    {
      id: "hour",
      resourceId: "court",
      name: "One hour",
      unit: "SESSION",
      catalogueUnit: "SLOT_60M",
      durationMinutes: 60,
      maxUnits: 3,
      minQuantity: 1,
      maxQuantity: 4,
      priceMinor: 1000,
      rateBasis: "BOOKING",
    },
  ],
  extras: [{ id: "ball", name: "Ball", priceMinor: 200, rateBasis: "UNIT" }],
};
const now = new Date("2030-01-06T12:00:00Z");
// Monday 7 January, 10:00 to 11:00 in Tunis.
const booking = {
  listingId: "listing",
  resourceKey: "venue-place:place:court",
  optionId: "hour",
  startsAt: new Date("2030-01-07T09:00:00Z"),
  endsAt: new Date("2030-01-07T10:00:00Z"),
  quantity: 4,
  units: 1,
};
const option = base.options[0]!;

test("a request expires after two days or when its session starts, whichever is first", () => {
  equal(
    venueRequestExpiry(now, new Date("2030-02-01T09:00:00Z")).toISOString(),
    "2030-01-08T12:00:00.000Z",
  );
  equal(venueRequestExpiry(now, booking.startsAt).getTime(), booking.startsAt.getTime());
  const pending = { status: "PENDING" as const, expiresAt: booking.startsAt };
  equal(venueBookingStatusAt(pending, now), "PENDING");
  equal(venueBookingStatusAt(pending, booking.startsAt), "EXPIRED");
  equal(venueBookingStatusAt({ ...pending, status: "CONFIRMED" }, booking.endsAt), "CONFIRMED");
});

test("a started session can be ended by the venue, and a running membership by either side", () => {
  const during = new Date("2030-01-07T09:30:00Z");
  const session = { ...booking, status: "CONFIRMED" as const };
  equal(canCancelVenueBooking(session, "CUSTOMER", now), true);
  equal(canCancelVenueBooking(session, "CUSTOMER", during), false);
  equal(canCancelVenueBooking(session, "OWNER", during), true);
  equal(canCancelVenueBooking(session, "OWNER", booking.endsAt), false);
  const membership = { ...session, endsAt: new Date("2031-01-07T09:00:00Z") };
  equal(canCancelVenueBooking(membership, "CUSTOMER", during), true);
  const row = { ...membership, revision: 3, expiresAt: booking.startsAt };
  equal(
    venueBookingTarget(row, { status: "CANCELLED", revision: 3 }, true, false, during),
    "CANCELLED",
  );
  // An unanswered request closes by itself; nobody can confirm a session that already began.
  throws(
    () =>
      venueBookingTarget(
        { ...row, status: "PENDING" },
        { status: "CONFIRMED", revision: 3 },
        false,
        true,
        during,
      ),
    /unavailable/i,
  );
});

test("one customer cannot hold an unlimited number of undecided requests", () => {
  requireVenueRequestAllowance({ listing: 2, total: 9 });
  throws(() => requireVenueRequestAllowance({ listing: 3, total: 3 }), /earlier requests/);
  throws(() => requireVenueRequestAllowance({ listing: 0, total: 10 }), /earlier requests/);
});

test("an edit that keeps what was booked is allowed; one that breaks it is not", () => {
  const honours = (change: Partial<VenueListing>) =>
    venueHonoursBooking(base, { ...base, ...change }, booking);
  equal(honours({ options: [{ ...option, priceMinor: 9000, maxUnits: 1 }] }), true);
  equal(honours({ blackoutDates: ["2030-03-07"], extras: [], currency: "EUR" }), true);
  equal(honours({ blackoutDates: ["2030-01-07"] }), false);
  equal(honours({ schedules: base.schedules.map((row) => ({ ...row, startMinute: 600 })) }), true);
  equal(honours({ schedules: base.schedules.map((row) => ({ ...row, startMinute: 660 })) }), false);
  equal(honours({ options: [{ ...option, durationMinutes: 90 }] }), false);
  equal(honours({ options: [{ ...option, id: "other" }] }), false);
  equal(honours({ activityId: "rental-tennis" }), false);
  equal(honours({ placeId: "elsewhere" }), false);
});

test("moving a scheduled class is refused while someone is booked into it", () => {
  const scheduled: VenueListing = {
    ...base,
    kind: "CLASS",
    attributes: {
      "schedule-type": "One-off event",
      "class-start-date": "2030-01-07",
      "class-start-time": "10:00",
    },
  };
  const at = (time: string) => ({
    ...scheduled,
    attributes: { ...scheduled.attributes, "class-start-time": time },
  });
  equal(venueHonoursBooking(scheduled, { ...scheduled, title: "New title" }, booking), true);
  equal(venueHonoursBooking(scheduled, at("11:00"), booking), false);
});

test("an unused pack keeps its session, not its price", () => {
  const lesson = { ...base, kind: "CLASS" as const, activityId: "class-vinyasa-yoga" };
  const { session, equipment } = venueGuestQuestions(lesson, []);
  const pack = {
    resourceKey: booking.resourceKey,
    optionId: "hour",
    guestAnswers: [...session, ...equipment].map(({ id, label, kind, options, min }) => ({
      id,
      label,
      kind,
      value: options?.[0] ?? min ?? 1,
    })),
  };
  equal(
    venueHonoursPack(lesson, { ...lesson, options: [{ ...option, priceMinor: 1 }] }, pack),
    true,
  );
  equal(
    venueHonoursPack(lesson, { ...lesson, options: [{ ...option, durationMinutes: 45 }] }, pack),
    false,
  );
});

test("a shared space can be resized as long as everyone already booked still fits", () => {
  const court = { ...base.resources[0]!, exclusive: false };
  const pair = [
    { ...booking, quantity: 2 },
    { ...booking, listingId: "second", quantity: 1 },
  ];
  equal(venueResourceFits({ ...court, capacity: 3 }, pair), true);
  equal(venueResourceFits({ ...court, capacity: 2 }, pair), false);
  equal(venueResourceFits({ ...court, capacity: 4, exclusive: true }, pair), false);
});

test("a class can hold a whole room and still sell every seat of the same lesson", () => {
  const lesson: VenueListing = {
    ...base,
    kind: "CLASS",
    attributes: { "class-format": "Small group" },
    options: [{ ...option, rateBasis: "PERSON" }],
  };
  const seat = {
    ...booking,
    quantity: 3,
    details: { exclusive: true, resourceCapacity: 4, optionId: "hour" },
  };
  const facts = venueOptionFacts(lesson, "hour");
  equal(venueSlotAvailable(booking, facts, 1, [seat]), true);
  equal(venueSlotAvailable(booking, facts, 2, [seat]), false);
  equal(venueSlotAvailable(booking, facts, 1, [{ ...seat, listingId: "rental" }]), false);
  const later = { startsAt: new Date("2030-01-07T09:30:00Z"), endsAt: booking.endsAt };
  equal(venueSlotAvailable(later, facts, 1, [seat]), false);
  const privateLesson = { ...lesson, attributes: { "class-format": "Private 1-on-1" } };
  equal(venueSlotAvailable(booking, venueOptionFacts(privateLesson, "hour"), 1, [seat]), false);
});

test("an extension charges today's price for the added time only", () => {
  const dearer = { ...base, options: [{ ...option, priceMinor: 5000 }] };
  const slot = { startsAt: booking.startsAt, endsAt: new Date("2030-01-07T11:00:00Z") };
  const terms = venueExtensionTerms(
    dearer,
    venueOptionFacts(dearer, "hour"),
    slot,
    {
      optionId: "hour",
      startsAt: slot.startsAt.toISOString(),
      units: 2,
      quantity: 4,
      extraIds: ["ball"],
    },
    {
      units: 1,
      totalMinor: 1200,
      lines: [
        { label: "One hour", quantity: 1, amountMinor: 1000 },
        { label: "Ball", quantity: 1, amountMinor: 200 },
      ],
    },
  );
  deepEqual(terms, {
    addedMinor: 5200,
    totalMinor: 6400,
    lines: [
      { label: "One hour", quantity: 2, amountMinor: 6000 },
      { label: "Ball", quantity: 2, amountMinor: 400 },
    ],
  });
});

test("only the Place owner's approval puts someone else's class on it", () => {
  const lesson = { ...base, kind: "CLASS" as const };
  equal(nextVenueHostApproval(base, true), null);
  equal(nextVenueHostApproval({ ...lesson, placeId: null }, false), null);
  equal(nextVenueHostApproval(lesson, true), "APPROVED");
  equal(nextVenueHostApproval(lesson, false), "PENDING");
  const previous = { listing: lesson, approval: "APPROVED" as const };
  const dearer = { ...lesson, title: "New", options: [{ ...option, priceMinor: 9 }] };
  equal(nextVenueHostApproval(dearer, false, previous), "APPROVED");
  const longer = { ...lesson, schedules: lesson.schedules.slice(1) };
  equal(nextVenueHostApproval(longer, false, previous), "PENDING");
  equal(nextVenueHostApproval(dearer, false, { listing: lesson, approval: "REFUSED" }), "REFUSED");
});
