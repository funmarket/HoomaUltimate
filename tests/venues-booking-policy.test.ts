import { validateVenueActivity } from "../apps/api/src/modules/venues/domain/venue-catalogue.js";
import { equal, throws } from "node:assert/strict";
import { test } from "node:test";
import type { VenueListing } from "../packages/contracts/src/venues.js";
import {
  candidateVenueSlots,
  venueOptionFacts,
  venueSlotAvailable,
} from "../apps/api/src/modules/venues/domain/venue-availability.js";
import { venueBookingTarget } from "../apps/api/src/modules/venues/domain/venue-booking-policy.js";
import { venueEstimate } from "../apps/api/src/modules/venues/domain/venue-pricing.js";

const listing: VenueListing = {
  id: "listing",
  revision: 1,
  place: null,
  timezone: "Europe/Paris",
  hostApproval: null,
  kind: "CLASS",
  placeId: null,
  title: "Tennis clinic",
  description: "",
  activityId: "class-tennis",
  attributes: {},
  amenities: [],
  published: true,
  currency: "EUR",
  paymentMethods: ["CASH"],
  instructions: "",
  blackoutDates: [],
  resources: [{ id: "court", name: "Court", capacity: 4, exclusive: false }],
  schedules: [{ resourceId: "court", weekday: 0, startMinute: 540, endMinute: 720 }],
  options: [
    {
      id: "option",
      resourceId: "court",
      name: "90-minute lesson",
      unit: "SESSION",
      durationMinutes: 90,
      maxUnits: 2,
      minQuantity: 1,
      maxQuantity: 4,
      priceMinor: 1_000,
      rateBasis: "PERSON",
    },
  ],
  extras: [{ id: "gear", name: "Gear hire", priceMinor: 300, rateBasis: "UNIT" }],
};
const now = new Date("2030-01-06T12:00:00Z");
const facts = venueOptionFacts(listing, "option");

test("a quote prices consecutive sessions and extras using their own rate bases", () => {
  const selection = { date: "2030-01-07", optionId: "option", quantity: 2, units: 2 };
  const slots = candidateVenueSlots(listing, facts, selection, now);
  equal(slots.length, 1);
  const slot = slots[0]!;
  equal(slot.startsAt.toISOString(), "2030-01-07T08:00:00.000Z");
  equal(slot.endsAt.toISOString(), "2030-01-07T11:00:00.000Z");
  const quoteInput = { ...selection, startsAt: slot.startsAt.toISOString(), extraIds: ["gear"] };
  equal(venueEstimate(listing, facts, slot, quoteInput).totalMinor, 4_600);
  throws(
    () => venueEstimate(listing, facts, slot, { ...quoteInput, extraIds: ["gear", "gear"] }),
    /distinct extras/,
  );
  equal(
    candidateVenueSlots({ ...listing, blackoutDates: [selection.date] }, facts, selection, now)
      .length,
    0,
  );
});

test("overlapping seats and an exclusive reservation block capacity", () => {
  const slot = {
    startsAt: new Date("2030-01-07T08:00:00Z"),
    endsAt: new Date("2030-01-07T11:00:00Z"),
  };
  const conflict = {
    listingId: "listing",
    startsAt: new Date("2030-01-07T09:30:00Z"),
    endsAt: new Date("2030-01-07T11:00:00Z"),
    quantity: 3,
    details: { exclusive: false, resourceCapacity: 4 },
  };
  equal(venueSlotAvailable(slot, facts, 1, [conflict]), true);
  equal(venueSlotAvailable(slot, facts, 2, [conflict]), false);
  equal(venueSlotAvailable(slot, facts, 1, [{ ...conflict, details: { exclusive: true } }]), false);
});

test("booking decisions require an authorized actor and the current revision", () => {
  const current = {
    status: "PENDING" as const,
    revision: 2,
    startsAt: new Date("2030-01-07T08:00:00Z"),
    endsAt: new Date("2030-01-07T09:00:00Z"),
    expiresAt: new Date("2030-01-07T08:00:00Z"),
  };
  const confirm = { status: "CONFIRMED" as const, revision: 2 };
  throws(() => venueBookingTarget(current, confirm, false, false, now), /not found/i);
  throws(() => venueBookingTarget(current, confirm, true, false, now), /unavailable/i);
  throws(
    () => venueBookingTarget(current, { ...confirm, revision: 1 }, false, true, now),
    /changed/i,
  );
  equal(venueBookingTarget(current, confirm, false, true, now), "CONFIRMED");
  equal(
    venueBookingTarget(current, { status: "CANCELLED", revision: 2 }, true, false, now),
    "CANCELLED",
  );
});

test("physical listings share reservation identity regardless of the resource name or listing ID", () => {
  const first = { ...listing, placeId: "place-1" };
  const renamed = {
    ...first,
    id: "second-listing",
    resources: first.resources.map((r) => ({ ...r, name: "Court renamed" })),
  };
  const separate = {
    ...first,
    resources: first.resources.map((r) => ({ ...r, id: "court-two" })),
    options: first.options.map((o) => ({ ...o, resourceId: "court-two" })),
  };
  equal(
    venueOptionFacts(first, "option").resourceKey ===
      venueOptionFacts(separate, "option").resourceKey,
    false,
  );
  equal(
    venueOptionFacts(first, "option").resourceKey,
    venueOptionFacts(renamed, "option").resourceKey,
  );
  equal(
    venueOptionFacts({ ...renamed, placeId: "place-2" }, "option").resourceKey ===
      venueOptionFacts(first, "option").resourceKey,
    false,
  );
});

test("workshop units and required activity fields are checked at the server boundary", () => {
  const workshop = {
    ...listing,
    activityId: "class-tennis-lesson",
    options: listing.options.map((option) => ({
      ...option,
      catalogueUnit: "MULTI_DAY",
      unit: "CAMP" as const,
      durationMinutes: 2 * 1440,
    })),
  };
  throws(() => validateVenueActivity(workshop), /eligible booking unit/);
  const attributes = { "class-format": "Workshop / camp" };
  throws(() => validateVenueActivity({ ...workshop, attributes }), /required activity fields/);
  validateVenueActivity({ ...workshop, attributes: { ...attributes, "camp-days": 2 } });
  throws(
    () =>
      validateVenueActivity({
        ...workshop,
        attributes: { ...attributes, "camp-days": 2, "gym-programs": ["gym-aqua-zumba"] },
      }),
    /gym programs/,
  );
});

test("a recurring class publishes only its actual first-day and weekly start; a one-off never repeats", () => {
  const scheduled: VenueListing = {
    ...listing,
    attributes: {
      "schedule-type": "Recurring weekly",
      "class-start-date": "2030-01-07",
      "class-start-time": "09:30",
    },
    options: listing.options.map((option) => ({ ...option, maxUnits: 1 })),
  };
  const selection = { date: "2030-01-07", optionId: "option", quantity: 1, units: 1 };
  const slot = candidateVenueSlots(
    scheduled,
    venueOptionFacts(scheduled, "option"),
    selection,
    now,
  );
  equal(slot.length, 1);
  equal(slot[0]?.startsAt.toISOString(), "2030-01-07T08:30:00.000Z");
  equal(
    candidateVenueSlots(
      scheduled,
      venueOptionFacts(scheduled, "option"),
      { ...selection, date: "2030-01-14" },
      now,
    ).length,
    1,
  );
  const oneOff: VenueListing = {
    ...scheduled,
    attributes: { ...scheduled.attributes, "schedule-type": "One-off event" },
  };
  equal(
    candidateVenueSlots(
      oneOff,
      venueOptionFacts(oneOff, "option"),
      { ...selection, date: "2030-01-14" },
      now,
    ).length,
    0,
  );
});
