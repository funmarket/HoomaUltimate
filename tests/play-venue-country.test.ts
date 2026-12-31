import assert from "node:assert/strict";
import test from "node:test";
import { readVenueGeography } from "../packages/frontend/src/maps/venue-geography.js";

test("only a selected country and a typed city are posted, including Kosovo", () => {
  const data = new FormData();
  data.set("address", "7 Stadium Road, Tunis, Tunisia");
  assert.deepEqual(readVenueGeography(data), {});
  data.set("venueCity", "  Prizren ");
  data.set("venueCountryCode", "XK");
  assert.deepEqual(readVenueGeography(data), { venueCity: "Prizren", venueCountryCode: "XK" });
  data.set("venueCountryCode", "ZZ");
  assert.deepEqual(readVenueGeography(data), { venueCity: "Prizren" });
});
