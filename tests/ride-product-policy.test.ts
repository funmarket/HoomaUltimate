import assert from "node:assert/strict";
import test from "node:test";
import {
  applyRideV2TripPatch,
  validateRideV2Trip,
} from "../apps/api/src/modules/rides/domain/ride-product-policy.js";
import type { RideV2EligibilityFacts } from "../apps/api/src/modules/rides/domain/ride-product-policy.js";
import type { RidePolicyErrorCode } from "../apps/api/src/modules/rides/domain/ride-policy.js";

const place = {
  placeId: "venue-1",
  moderationStatus: "APPROVED",
  archived: false,
  latitude: 0,
  longitude: 11,
} as const;
const facts = {
  place,
  footballVenue: {
    placeId: place.placeId,
    latitude: place.latitude,
    longitude: place.longitude,
    pitch: true,
    stadium: false,
  },
  match: { eventId: "game", status: "PUBLISHED", viewerCanAccess: true, placeId: place.placeId },
} satisfies RideV2EligibilityFacts;
const canonical = { type: "PLACE", placeId: place.placeId } as const;
const custom = { type: "CUSTOM", customDestinationLabel: "Stop near the library" } as const;
const free = { type: "FREE" } as const;
const cash = { type: "CASH", amountMinor: 1234, currency: "TND" } as const;
const perSeat = { ...cash, basis: "PER_SEAT" } as const;
const total = { ...cash, basis: "TOTAL" } as const;
const split = { ...perSeat, type: "SPLIT_GAS" } as const;

// Expected matrix declared independently of the production registry, so drift fails the test.
const products = [
  ["MATCHDAY_RIDE", ["OFFER", "REQUEST"], ["place"], ["free", "cash"]],
  ["HOOMA_RIDE", ["OFFER", "REQUEST"], ["place"], ["free", "cash"]],
  ["ON_MY_WAY", ["OFFER"], ["place", "custom"], ["free", "cash"]],
  ["SPLIT_GAS", ["OFFER"], ["place", "custom"], ["split"]],
  ["REQUEST_RIDE", ["REQUEST"], ["place", "custom"], ["free", "cash"]],
  ["PICK_ME_UP", [], [], []],
  ["RIDE_SERVICE", [], [], []],
] as const satisfies readonly (readonly [
  string,
  readonly string[],
  readonly string[],
  readonly string[],
])[];
const destinations = {
  place: canonical,
  custom,
  event: { type: "EVENT", eventId: "game" },
  none: null,
};
const terms = { free, cash, perSeat, total, split };

for (const [productId, allowedActors, allowedDestinations, allowedTerms] of products) {
  for (const actor of ["OFFER", "REQUEST"] as const) {
    for (const [destinationKind, destination] of Object.entries(destinations)) {
      for (const [termsKind, compensationTerms] of Object.entries(terms)) {
        test(`${productId}: ${actor} / ${destinationKind} / ${termsKind}`, () => {
          const input = { productId, actor, destination, compensationTerms };
          let expected: RidePolicyErrorCode | undefined;
          if (productId === "PICK_ME_UP" && destination !== null)
            expected = "RIDE_DESTINATION_FORBIDDEN";
          else if (productId === "PICK_ME_UP" || productId === "RIDE_SERVICE")
            expected = "RIDE_PRODUCT_UNAVAILABLE";
          else if (!(allowedActors as readonly string[]).includes(actor))
            expected = "RIDE_PRODUCT_ACTOR_INCOMPATIBLE";
          else if (destinationKind === "none") expected = "RIDE_DESTINATION_REQUIRED";
          else if (destinationKind === "event") expected = "RIDE_DESTINATION_INCOMPATIBLE";
          else {
            const cashForm =
              termsKind === "cash" || termsKind === "perSeat" || termsKind === "total";
            const correctCashForm = !cashForm || (termsKind === "cash") === (actor === "REQUEST");
            const allowedTermsKind = (allowedTerms as readonly string[]).includes(
              cashForm ? "cash" : termsKind,
            );
            if (!correctCashForm || !allowedTermsKind) expected = "RIDE_COMPENSATION_INCOMPATIBLE";
            else if (!(allowedDestinations as readonly string[]).includes(destinationKind))
              expected = "RIDE_DESTINATION_INCOMPATIBLE";
          }
          if (expected) assert.throws(() => validateRideV2Trip(input, facts), { code: expected });
          else assert.deepEqual(validateRideV2Trip(input, facts), input);
        });
      }
    }
  }
}

const matchday = {
  productId: "MATCHDAY_RIDE",
  actor: "OFFER",
  destination: canonical,
  matchEventId: "game",
  compensationTerms: free,
} as const;

test("effective update preserves omitted values, explicitly clears match, and replaces whole nested values", () => {
  const current = validateRideV2Trip(matchday, facts);
  assert.deepEqual(applyRideV2TripPatch(current, {}, facts), current);
  assert.deepEqual(applyRideV2TripPatch(current, { matchEventId: undefined }, facts), current);
  assert.deepEqual(applyRideV2TripPatch(current, { matchEventId: null }, facts), {
    ...current,
    matchEventId: null,
  });
  assert.deepEqual(applyRideV2TripPatch(current, { compensationTerms: total }, facts), {
    ...current,
    compensationTerms: total,
  });
  const next = { ...place, placeId: "venue-2" };
  const nextFacts = {
    place: next,
    footballVenue: { ...facts.footballVenue, placeId: next.placeId },
    match: { ...facts.match, eventId: "game-2", placeId: next.placeId },
  };
  assert.deepEqual(
    applyRideV2TripPatch(
      current,
      { destination: { type: "PLACE", placeId: "venue-2" }, matchEventId: "game-2" },
      nextFacts,
    ),
    { ...current, destination: { type: "PLACE", placeId: "venue-2" }, matchEventId: "game-2" },
  );
  assert.deepEqual(current, matchday);
});

test("effective update rejects forbidden changes and fresh facts that invalidate unchanged fields", () => {
  const current = validateRideV2Trip(matchday, facts);
  for (const [patch, code] of [
    [{ productId: "HOOMA_RIDE" }, "RIDE_PRODUCT_IMMUTABLE"],
    [{ productId: "MATCHDAY_RIDE" }, "RIDE_PRODUCT_IMMUTABLE"],
    [{ actor: "REQUEST" }, "RIDE_ACTOR_IMMUTABLE"],
    [{ context: "MATCHDAY" }, "RIDE_LEGACY_PRODUCT_CONFLICT"],
    [{ destination: null }, "RIDE_DESTINATION_REQUIRED"],
    [{ destination: custom }, "RIDE_DESTINATION_INCOMPATIBLE"],
    [{ destination: { type: "PLACE", placeId: "other" } }, "RIDE_CANONICAL_PLACE_UNAVAILABLE"],
    [{ compensationTerms: null }, "RIDE_COMPENSATION_INVALID"],
    [{ compensationTerms: split }, "RIDE_COMPENSATION_INCOMPATIBLE"],
    [{ compensationTerms: { amountMinor: 12 } }, "RIDE_COMPENSATION_INVALID"],
    [{ matchEventId: "game-2" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ matchEventId: "" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ place: {} }, "RIDE_PRODUCT_INPUT_INVALID"],
  ] as const)
    assert.throws(() => applyRideV2TripPatch(current, patch, facts), { code });

  for (const [invalidFacts, code] of [
    [{ ...facts, footballVenue: null }, "RIDE_FOOTBALL_VENUE_INELIGIBLE"],
    [{ ...facts, place: { ...place, archived: true } }, "RIDE_CANONICAL_PLACE_UNAVAILABLE"],
    [{ ...facts, place: { ...place, latitude: null } }, "RIDE_COORDINATE_PAIR_INVALID"],
    [{ ...facts, match: { ...facts.match, status: "CANCELLED" } }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...facts, match: { ...facts.match, viewerCanAccess: false } }, "RIDE_MATCH_INACCESSIBLE"],
  ] as const)
    assert.throws(() => applyRideV2TripPatch(current, {}, invalidFacts), { code });
});

test("policy emits explicit input errors and shares the legacy payment execution guard", () => {
  const { productId: _product, ...noProduct } = matchday;
  for (const input of [
    noProduct,
    { ...matchday, productId: "MATCHDAY" },
    { ...matchday, productId: "GENERAL" },
    { ...matchday, productId: "ANYWHERE" },
    { ...matchday, productId: "?" },
  ]) {
    assert.throws(() => validateRideV2Trip(input, facts), { code: "RIDE_PRODUCT_INVALID" });
  }
  assert.throws(() => validateRideV2Trip({ ...matchday, context: undefined }, facts), {
    code: "RIDE_LEGACY_PRODUCT_CONFLICT",
  });
  assert.throws(() => validateRideV2Trip({ id: "old", context: "MATCHDAY" }, facts), {
    code: "RIDE_LEGACY_PRODUCT_CONFLICT",
  });
  assert.throws(() => validateRideV2Trip({ ...matchday, actor: undefined }, facts), {
    code: "RIDE_PRODUCT_ACTOR_INCOMPATIBLE",
  });
  assert.throws(() => validateRideV2Trip({ ...matchday, pickupLocation: {} }, facts), {
    code: "RIDE_PRODUCT_INPUT_INVALID",
  });
  assert.throws(
    () =>
      validateRideV2Trip(
        { ...matchday, compensationTerms: { ...cash, amountMinor: Infinity } },
        facts,
      ),
    { code: "RIDE_COMPENSATION_INVALID" },
  );
  for (const field of [
    "paymentIntentId",
    "checkoutSessionId",
    "settlementId",
    "walletTransactionId",
    "cardPaymentId",
    "telegramStarsChargeId",
    "paidStatus",
    "paymentReceivedStatus",
  ]) {
    const extra = { [field]: "payment" };
    for (const input of [
      { ...matchday, ...extra },
      { ...matchday, compensationTerms: { ...free, ...extra } },
    ]) {
      assert.throws(() => validateRideV2Trip(input, facts), {
        code: "RIDE_COMPENSATION_PAYMENT_FORBIDDEN",
      });
    }
    assert.throws(
      () => applyRideV2TripPatch(matchday, { compensationTerms: { ...free, ...extra } }, facts),
      { code: "RIDE_COMPENSATION_PAYMENT_FORBIDDEN" },
    );
  }
});
