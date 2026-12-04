import assert from "node:assert/strict";
import test from "node:test";
import {
  validateRideV2Trip,
  type RideV2EligibilityFacts,
} from "../apps/api/src/modules/rides/domain/ride-product-policy.js";

const place = {
  placeId: "fixture-place",
  moderationStatus: "APPROVED",
  archived: false,
  latitude: 0,
  longitude: -8,
} as const;
const pitch = { placeId: place.placeId, latitude: 0, longitude: -8, pitch: true, stadium: false };
const stadium = { ...pitch, pitch: false, stadium: true };
const destination = { type: "PLACE", placeId: place.placeId } as const;
const match = {
  eventId: "match-1",
  placeId: place.placeId,
  status: "PUBLISHED",
  viewerCanAccess: true,
};
const trip = {
  productId: "MATCHDAY_RIDE",
  actor: "REQUEST",
  destination,
  compensationTerms: { type: "FREE" },
} as const;

test("Match Day consumes authoritative Pitch and reviewed Stadium facts independently", () => {
  for (const footballVenue of [pitch, stadium, { ...stadium, pitch: true }]) {
    assert.deepEqual(validateRideV2Trip(trip, { place, footballVenue }), trip);
    assert.equal(
      validateRideV2Trip({ ...trip, matchEventId: match.eventId }, { place, footballVenue, match })
        .matchEventId,
      match.eventId,
    );
  }
  for (const [classification, footballVenue] of [
    ["ordinary approved Place", null],
    ["pending Stadium", null],
    ["rejected Stadium", null],
    ["unreviewed Stadium", null],
    ["category-only Stadium", null],
    ["wrong Place", { ...stadium, placeId: "other" }],
    ["stale coordinates", { ...stadium, latitude: 20 }],
    ["no capabilities", { ...stadium, stadium: false }],
  ] as const) {
    // The Places reader returns null for unqualified classifications; Ride never gets
    // classification text or recomputes review. The R03 integration tests prove that projection.
    assert.throws(
      () => validateRideV2Trip(trip, { place, footballVenue }),
      { code: "RIDE_FOOTBALL_VENUE_INELIGIBLE" },
      classification,
    );
  }
});

test("both catalogue products require an approved active Place and complete authoritative coordinates", () => {
  for (const productId of ["MATCHDAY_RIDE", "HOOMA_RIDE"] as const) {
    const input = { ...trip, productId };
    for (const invalidPlace of [
      null,
      { ...place, placeId: "other" },
      { ...place, moderationStatus: "PENDING" },
      { ...place, moderationStatus: "REJECTED" },
      { ...place, archived: true },
    ] as const) {
      assert.throws(
        () => validateRideV2Trip(input, { place: invalidPlace, footballVenue: pitch }),
        { code: "RIDE_CANONICAL_PLACE_UNAVAILABLE" },
      );
    }
    for (const [latitude, longitude] of [
      [null, null],
      [null, 0],
      [0, null],
      [null, -8],
      [NaN, 0],
      [91, 0],
      [0, -181],
      [Infinity, 0],
    ]) {
      assert.throws(
        () =>
          validateRideV2Trip(input, {
            place: { ...place, latitude, longitude },
            footballVenue: pitch,
          }),
        { code: "RIDE_COORDINATE_PAIR_INVALID" },
      );
    }
  }
  const ordinaryHooma = { ...trip, productId: "HOOMA_RIDE" };
  for (const [latitude, longitude] of [
    [0, 0],
    [90, 180],
    [-90, -180],
    [-20, 25],
  ]) {
    assert.deepEqual(
      validateRideV2Trip(ordinaryHooma, { place: { ...place, latitude, longitude } }),
      ordinaryHooma,
    );
  }
  const arbitraryPlace = { ...trip, productId: "REQUEST_RIDE" };
  assert.deepEqual(
    validateRideV2Trip(arbitraryPlace, { place: { ...place, latitude: null, longitude: null } }),
    arbitraryPlace,
  );
  assert.throws(() => validateRideV2Trip(arbitraryPlace, { place: { ...place, latitude: null } }), {
    code: "RIDE_COORDINATE_PAIR_INVALID",
  });
});

test("match is supplementary; publication, viewer access, and the matching canonical Place are required", () => {
  const input = { ...trip, matchEventId: "match-1" };
  const trusted = { footballVenue: stadium, place };
  for (const [badMatch, code] of [
    [undefined, "RIDE_MATCH_CONTEXT_INVALID"],
    [null, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, eventId: "other" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, status: "CANCELLED" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, status: "DRAFT" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, status: "COMPLETED" }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, placeId: null }, "RIDE_MATCH_CONTEXT_INVALID"],
    [{ ...match, placeId: "other" }, "RIDE_MATCH_VENUE_MISMATCH"],
    [{ ...match, viewerCanAccess: false, placeId: "other" }, "RIDE_MATCH_INACCESSIBLE"],
  ] as const) {
    assert.throws(() => validateRideV2Trip(input, { ...trusted, match: badMatch }), { code });
  }
  assert.throws(() => validateRideV2Trip(input, { place, match }), {
    code: "RIDE_FOOTBALL_VENUE_INELIGIBLE",
  });
  assert.throws(
    () => validateRideV2Trip({ ...input, productId: "HOOMA_RIDE" }, { ...trusted, match }),
    { code: "RIDE_MATCH_CONTEXT_INVALID" },
  );
  const arbitrary = {
    ...input,
    productId: "REQUEST_RIDE",
    destination: { type: "CUSTOM", customDestinationLabel: "Station" },
  };
  assert.throws(() => validateRideV2Trip(arbitrary, { ...trusted, match }), {
    code: "RIDE_MATCH_CONTEXT_INVALID",
  });
});

test("arbitrary destinations accept valid labelled points and no point, not invalid or partial pairs", () => {
  const input = {
    ...trip,
    productId: "REQUEST_RIDE",
    destination: { type: "CUSTOM", customDestinationLabel: "North gate" },
  };
  const none: RideV2EligibilityFacts = {};
  assert.deepEqual(validateRideV2Trip(input, none), input);
  for (const [latitude, longitude] of [
    [0, 0],
    [90, -180],
    [-90, 180],
    [-16, -21],
  ]) {
    const withPoint = { ...input, destination: { ...input.destination, latitude, longitude } };
    assert.deepEqual(validateRideV2Trip(withPoint, none), withPoint);
  }
  for (const [latitude, longitude] of [
    [0, null],
    [undefined, 0],
    [NaN, 0],
    [0, Infinity],
    [-91, 0],
    [0, 181],
  ]) {
    assert.throws(
      () =>
        validateRideV2Trip(
          { ...input, destination: { ...input.destination, latitude, longitude } },
          none,
        ),
      { code: "RIDE_COORDINATE_PAIR_INVALID" },
    );
  }
});
