import assert from "node:assert/strict";
import test from "node:test";
import {
  legacyRideIdentitySchema,
  rideProductIdSchema,
  rideProducts,
  rideV2DestinationSchema,
  rideV2TripInputSchema,
  rideV2TripPatchSchema,
  rideSplitGasTermsSchema,
} from "../packages/contracts/src/ride-products.js";
import {
  currencyMinorUnitExponent,
  supportedCashCurrencies,
} from "../packages/contracts/src/money.js";

const valid = {
  productId: "ON_MY_WAY",
  actor: "OFFER",
  destination: { type: "CUSTOM", customDestinationLabel: "Station" },
  compensationTerms: { type: "FREE" },
};

test("R04 registry contains precisely the explicit product IDs, without an implicit default", () => {
  assert.deepEqual(Object.keys(rideProducts), [
    "MATCHDAY_RIDE",
    "HOOMA_RIDE",
    "ON_MY_WAY",
    "SPLIT_GAS",
    "REQUEST_RIDE",
    "PICK_ME_UP",
    "RIDE_SERVICE",
  ]);
  for (const key of Object.keys(rideProducts)) assert.equal(rideProductIdSchema.parse(key), key);
  for (const id of [undefined, null, "", "UNKNOWN", "ANYWHERE", "MATCHDAY", "GENERAL"]) {
    assert.equal(rideProductIdSchema.safeParse(id).success, false, String(id));
    assert.equal(rideV2TripInputSchema.safeParse({ ...valid, productId: id }).success, false);
  }
  assert.equal(rideProducts.PICK_ME_UP.policyAvailability, "RESERVED_A2");
  assert.equal(rideProducts.PICK_ME_UP.pickup, "CURRENT_GPS_ONLY");
  assert.equal(rideProducts.PICK_ME_UP.destination, "NONE");
  assert.equal(rideProducts.RIDE_SERVICE.lifecycle, "PROVIDER_LISTING");
  assert.equal(rideProducts.RIDE_SERVICE.policyAvailability, "RESERVED_A3");
});

test("legacy decoder preserves original identifiers/contexts without deriving a V2 product", () => {
  for (const context of ["MATCHDAY", "GENERAL"]) {
    assert.deepEqual(legacyRideIdentitySchema.parse({ id: "historic-91", context }), {
      kind: "LEGACY",
      id: "historic-91",
      context,
    });
    assert.equal(
      legacyRideIdentitySchema.safeParse({ id: "historic-91", context, productId: "MATCHDAY_RIDE" })
        .success,
      false,
    );
  }
  assert.equal(
    legacyRideIdentitySchema.safeParse({ id: "historic-91", context: "MATCHDAY_RIDE" }).success,
    false,
  );
});

test("strict V2 commands reject legacy, conflicting destination, and private/execution fields", () => {
  assert.deepEqual(rideV2TripInputSchema.parse(valid), valid);
  for (const input of [
    { ...valid, context: "GENERAL" },
    { ...valid, productId: "MATCHDAY_RIDE" },
    { ...valid, productId: "HOOMA_RIDE" },
    { ...valid, productId: "PICK_ME_UP" },
    { ...valid, productId: "RIDE_SERVICE" },
    { ...valid, productId: "SPLIT_GAS" },
    { ...valid, actor: "REQUEST" },
    { ...valid, matchEventId: "match" },
    { ...valid, originLocation: {} },
    { ...valid, pickupLocation: {} },
    { ...valid, footballVenue: {} },
    { ...valid, place: {} },
    { ...valid, destination: { type: "PLACE", placeId: "stadium", eventId: "match" } },
    { ...valid, destination: { type: "PLACE", placeId: "stadium", latitude: 4, longitude: 5 } },
    { ...valid, destination: { ...valid.destination, placeId: "stadium" } },
    { ...valid, destination: { ...valid.destination, exactPickup: "private" } },
    { ...valid, destination: { type: "EVENT", eventId: "match" } },
    { ...valid, matchEventId: "" },
    { ...valid, compensationTerms: { type: "FREE", paymentIntentId: "no" } },
    { ...valid, compensationTerms: { type: "FREE", providerChargeId: "no" } },
    { ...valid, settlementId: "no" },
  ])
    assert.equal(rideV2TripInputSchema.safeParse(input).success, false);
  assert.deepEqual(rideV2TripPatchSchema.parse({ matchEventId: null }), { matchEventId: null });
  assert.deepEqual(rideV2TripPatchSchema.parse({}), {});
  for (const patch of [
    { actor: "REQUEST" },
    { productId: "ON_MY_WAY" },
    { context: "GENERAL" },
    { place: {} },
  ]) {
    assert.equal(rideV2TripPatchSchema.safeParse(patch).success, false);
  }
});

test("destination coordinate pairs and custom description use shared geographic and legacy text limits", () => {
  const input = valid.destination;
  for (const [latitude, longitude] of [
    [0, 90],
    [-90, 180],
    [90, -180],
    [0, 0],
    [20, -10],
    [null, null],
  ]) {
    assert.equal(
      rideV2DestinationSchema.safeParse({ ...input, latitude, longitude }).success,
      true,
    );
  }
  for (const [latitude, longitude] of [
    [91, 1],
    [10, -181],
    [NaN, 0],
    [0, Infinity],
    [null, 0],
    [0, undefined],
    ["12", 45],
  ]) {
    assert.equal(
      rideV2DestinationSchema.safeParse({ ...input, latitude, longitude }).success,
      false,
    );
  }
  for (const label of ["", "   ", "a".repeat(161)]) {
    assert.equal(
      rideV2DestinationSchema.safeParse({ ...input, customDestinationLabel: label }).success,
      false,
    );
  }
  assert(
    rideV2DestinationSchema.safeParse({ ...input, customDestinationLabel: "a".repeat(160) })
      .success,
  );
  assert.equal(rideV2DestinationSchema.safeParse({ type: "PLACE", placeId: " " }).success, false);
});

test("SPLIT_GAS reuses supported currencies and rejects terms incompatible with storage and basis", () => {
  const terms = { type: "SPLIT_GAS", basis: "PER_SEAT", amountMinor: 1, currency: "TND" };
  assert.deepEqual(currencyMinorUnitExponent, { TND: 3, EUR: 2, USD: 2 });
  for (const currency of supportedCashCurrencies) {
    assert.deepEqual(rideSplitGasTermsSchema.parse({ ...terms, currency }), { ...terms, currency });
  }
  for (const amountMinor of [
    undefined,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    2_147_483_648,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(rideSplitGasTermsSchema.safeParse({ ...terms, amountMinor }).success, false);
  }
  assert(rideSplitGasTermsSchema.safeParse({ ...terms, amountMinor: 2_147_483_647 }).success);
  for (const currency of [undefined, "GBP", "BTC"]) {
    assert.equal(rideSplitGasTermsSchema.safeParse({ ...terms, currency }).success, false);
  }
  assert.equal(rideSplitGasTermsSchema.safeParse({ ...terms, basis: "TOTAL" }).success, false);
  assert.equal(rideSplitGasTermsSchema.safeParse({ ...terms, paidStatus: "PAID" }).success, false);
});
