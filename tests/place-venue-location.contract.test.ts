import assert from "node:assert/strict";
import test from "node:test";
import {
  placeUpdateSchema,
  placeVenueLocationUpdateSchema,
} from "../packages/contracts/src/places.ts";

test("Place venue location accepts a recognized ISO country and IANA timezone", () => {
  assert.deepEqual(
    placeVenueLocationUpdateSchema.parse({ countryCode: "TN", timezone: "Africa/Tunis" }),
    { countryCode: "TN", timezone: "Africa/Tunis" },
  );
  assert.deepEqual(placeVenueLocationUpdateSchema.parse({ countryCode: null, timezone: null }), {
    countryCode: null,
    timezone: null,
  });
});

test("Place venue location rejects invalid, lowercase, incomplete, and extra fields", () => {
  for (const value of [
    { countryCode: "Tn", timezone: "Africa/Tunis" },
    { countryCode: "ZZ", timezone: "Africa/Tunis" },
    { countryCode: "USA", timezone: "Africa/Tunis" },
    { countryCode: "TN", timezone: "Mars/Olympus" },
    { countryCode: "TN", timezone: "+01:00" },
    { countryCode: "TN", timezone: null },
    { countryCode: "TN", timezone: "Africa/Tunis", city: "Tunis" },
  ]) {
    assert.equal(placeVenueLocationUpdateSchema.safeParse(value).success, false);
  }
  assert.equal(
    placeUpdateSchema.safeParse({ countryCode: "TN", timezone: "Africa/Tunis" }).success,
    false,
  );
});
