import assert from "node:assert/strict";
import test from "node:test";
import {
  countryFromVenueAddress,
  countryFromVenueLookup,
} from "../packages/frontend/src/events/play-venue-country.js";

test("a complete country name at the end of a venue address auto-fills without a lookup", () => {
  assert.equal(countryFromVenueAddress("7 Stadium Road, Tunis, Tunisia", "en"), "TN");
  assert.equal(countryFromVenueAddress("شارع الملعب، تونس", "ar"), "TN");
  assert.equal(countryFromVenueAddress("7 Stadium Road, Tunis", "en"), null);
  assert.equal(countryFromVenueAddress("France Street, Tunis", "en"), null);
});

test("only an unambiguous provider country auto-fills", () => {
  const hit = (countryCode?: string) => ({
    label: "Venue",
    latitude: 1,
    longitude: 2,
    external: { provider: "openstreetmap" as const, names: {}, address: { countryCode } },
  });
  assert.equal(countryFromVenueLookup([hit("TN"), hit("TN")]), "TN");
  assert.equal(countryFromVenueLookup([hit("FR"), hit("TN")]), null);
  assert.equal(countryFromVenueLookup([hit("TN"), hit()]), null);
  assert.equal(countryFromVenueLookup([]), null);
});
