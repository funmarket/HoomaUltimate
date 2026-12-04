import assert from "node:assert/strict";
import test from "node:test";
import {
  ownerRideV2OfferSchema,
  ownerRideV2RequestSchema,
  type RideProductId,
  type RideV2Actor,
} from "@hooma/contracts/ride-products";
import {
  newRideProductDraft,
  prepareRideProductDraft,
  rideProductDraftFromOwner,
} from "../packages/frontend/src/rides/ride-product-draft.js";
import { dateTimeInputValueFromIso } from "../packages/frontend/src/rides/ride-view-model.js";

const departure = "2030-05-08T12:34:56.789Z";
const expiry = "2030-05-09T01:23:45.678Z";
const now = Date.parse("2030-05-08T00:00:00.000Z");
const location = { label: "Private marker", latitude: 0, longitude: -10 };
const place = {
  type: "PLACE",
  placeId: "venue-1",
  name: "Fixture pitch",
  city: null,
  houma: null,
} as const;
const requiredPairs = [
  ["MATCHDAY_RIDE", "OFFER"],
  ["MATCHDAY_RIDE", "REQUEST"],
  ["HOOMA_RIDE", "OFFER"],
  ["HOOMA_RIDE", "REQUEST"],
  ["ON_MY_WAY", "OFFER"],
  ["SPLIT_GAS", "OFFER"],
  ["REQUEST_RIDE", "REQUEST"],
] as const;

function filled(product: RideProductId, actor: RideV2Actor) {
  const draft = newRideProductDraft(product, actor);
  draft.areaLabel = "Public district";
  draft.privateLocation = location;
  draft.departureAt = dateTimeInputValueFromIso(departure);
  draft.expiryAt = dateTimeInputValueFromIso(expiry);
  draft.destination =
    draft.destination.type === "PLACE"
      ? {
          ...draft.destination,
          placeId: place.placeId,
          selectionLabel: place.name,
          ...(product === "MATCHDAY_RIDE"
            ? { matchEventId: "match-1", matchEventLabel: "Fixture" }
            : {}),
        }
      : {
          ...draft.destination,
          customDestinationLabel: "Central station",
          customDestinationLocation: { latitude: 0, longitude: -9 },
        };
  if (product === "SPLIT_GAS") draft.compensation.amount = "12.345";
  return draft;
}

test("all seven R08 combinations construct canonical actor-specific create payloads", () => {
  for (const [product, actor] of requiredPairs) {
    const draft = filled(product, actor);
    const start = prepareRideProductDraft(draft, undefined, now);
    assert.equal(start.mode, "create");
    if (start.mode !== "create") throw new Error("Expected create mode");
    assert.equal(start.actor, actor);
    assert.equal(start.payload.productId, product);
    assert.equal("context" in start.payload, false);
    assert.equal("actor" in start.payload, false);
    assert.equal("selectionLabel" in start.payload.destination, false);
    assert.equal("matchEventLabel" in start.payload, false);
    assert.equal(start.payload.destination.type, draft.destination.type);
    assert.equal(start.payload.matchEventId, product === "MATCHDAY_RIDE" ? "match-1" : null);
    if (start.actor === "REQUEST") {
      assert.deepEqual(start.payload.pickupLocation, location);
      assert.equal(start.payload.passengerCount, 1);
      assert.deepEqual(start.payload.audience, { scope: "GLOBAL" });
      assert.equal("vehicleMake" in start.payload, false);
    } else {
      assert.deepEqual(start.payload.originLocation, location);
      assert.equal(start.payload.totalSeats, 2);
      assert.equal("audience" in start.payload, false);
    }
    if (product === "SPLIT_GAS") {
      assert.deepEqual(start.payload.compensationTerms, {
        type: "SPLIT_GAS",
        amountMinor: 12345,
        currency: "TND",
        basis: "PER_SEAT",
      });
    }
  }
});

function ownerOffer() {
  return ownerRideV2OfferSchema.parse({
    id: "offer-1",
    kind: "V2",
    status: "OPEN",
    productId: "MATCHDAY_RIDE",
    destination: place,
    matchEventId: "match-1",
    originAreaLabel: "Public district",
    originLocation: location,
    departureAt: departure,
    totalSeats: 3,
    availableSeats: 2,
    compensationTerms: { type: "CASH", amountMinor: 12003, currency: "TND", basis: "TOTAL" },
    vehicleMake: "Fixture make",
    vehicleModel: "Fixture model",
    vehicleColor: null,
    note: "Saved note",
    hasVehiclePhoto: true,
    waypoints: [{ id: "waypoint", placeId: "stop-1", sequence: 3, areaLabel: "Test waypoint" }],
    createdAt: departure,
    updatedAt: departure,
    driverUserId: "driver",
    participations: [],
  });
}

function ownerRequest() {
  return ownerRideV2RequestSchema.parse({
    id: "request-1",
    kind: "V2",
    status: "OPEN",
    productId: "REQUEST_RIDE",
    destination: { type: "CUSTOM", label: "Station" },
    customDestinationLocation: { latitude: 0, longitude: -9 },
    matchEventId: null,
    pickupAreaLabel: "Public district",
    pickupLocation: location,
    passengerCount: 1,
    desiredDepartureAt: departure,
    expiresAt: expiry,
    note: "Saved note",
    compensationTerms: { type: "CASH", amountMinor: 1303, currency: "TND" },
    createdAt: departure,
    updatedAt: departure,
    requesterUserId: "rider",
    audience: {
      scope: "COMMUNITY",
      communities: [
        { id: "community-1", name: "First", slug: "first" },
        { id: "community-2", name: "Second", slug: "second" },
      ],
    },
  });
}

test("offer update omits untouched exact dates, vehicle, destination and canonical waypoint IDs", () => {
  const original = rideProductDraftFromOwner("OFFER", ownerOffer());
  assert.equal(original.compensation.amount, "12.003");
  assert.equal(original.destination.selectionLabel, place.name);
  assert.deepEqual(prepareRideProductDraft(original, original, now), {
    actor: "OFFER",
    mode: "edit",
    payload: {},
  });
  const draft = {
    ...original,
    note: "",
    areaLabel: "Updated",
    destination: { ...original.destination, matchEventId: null },
  };
  assert.deepEqual(prepareRideProductDraft(draft, original, now), {
    actor: "OFFER",
    mode: "edit",
    payload: { originAreaLabel: "Updated", note: null, matchEventId: null },
  });
  assert.throws(
    () => prepareRideProductDraft({ ...draft, productId: "HOOMA_RIDE" }, original, now),
    /cannot change/,
  );
});

test("request update preserves saved audience snapshot, optional location and expiry unless changed", () => {
  const original = rideProductDraftFromOwner("REQUEST", ownerRequest());
  assert.equal(original.audience, null);
  assert.equal(original.audienceLabel, "First, Second");
  assert.deepEqual(original.destination.customDestinationLocation, { latitude: 0, longitude: -9 });
  assert.deepEqual(
    prepareRideProductDraft({ ...original, seats: "2", privateLocation: null }, original, now),
    { actor: "REQUEST", mode: "edit", payload: { pickupLocation: null, passengerCount: 2 } },
  );
  assert.deepEqual(
    prepareRideProductDraft({ ...original, audience: { scope: "GLOBAL" } }, original, now),
    { actor: "REQUEST", mode: "edit", payload: { audience: { scope: "GLOBAL" } } },
  );
  assert.throws(
    () =>
      prepareRideProductDraft(
        { ...original, expiryAt: dateTimeInputValueFromIso("2031-05-10T12:00:00Z") },
        original,
        Date.parse(expiry),
      ),
    /expiry must be in the future/,
  );
});

test("invalid or unavailable draft choices fail before issuing a command", () => {
  assert.throws(
    () => prepareRideProductDraft(filled("PICK_ME_UP", "REQUEST"), undefined, now),
    /unavailable/,
  );
  assert.throws(
    () => prepareRideProductDraft(filled("SPLIT_GAS", "REQUEST"), undefined, now),
    /does not support/,
  );
  for (const product of ["MATCHDAY_RIDE", "HOOMA_RIDE"] as const) {
    const draft = filled(product, "OFFER");
    draft.destination = {
      type: "CUSTOM",
      customDestinationLabel: "not canonical",
      placeId: "",
      eventId: "",
    };
    assert.throws(() => prepareRideProductDraft(draft, undefined, now), /catalogue/);
  }
  const split = filled("SPLIT_GAS", "OFFER");
  split.compensation.amount = "12.3456";
  assert.throws(() => prepareRideProductDraft(split, undefined, now), /decimal places/);
  split.compensation.amount = "12.3";
  split.compensation.basis = "TOTAL";
  assert.throws(() => prepareRideProductDraft(split, undefined, now), /per-seat/);
  split.compensation.basis = "PER_SEAT";
  split.compensation.currency = "UNSUPPORTED" as never;
  assert.throws(() => prepareRideProductDraft(split, undefined, now), /supported currency/);
  const request = filled("REQUEST_RIDE", "REQUEST");
  request.seats = "0";
  assert.throws(() => prepareRideProductDraft(request, undefined, now), /passenger count/);
  request.seats = "2";
  request.note = "x".repeat(1201);
  assert.throws(() => prepareRideProductDraft(request, undefined, now), /Note:/);
  const day = filled("MATCHDAY_RIDE", "OFFER");
  day.departureAt = "2030-02-30T15:00";
  assert.throws(() => prepareRideProductDraft(day, undefined, now), /valid departure/);
});
