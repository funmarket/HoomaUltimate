import assert from "node:assert/strict";
import test from "node:test";
import { findMatchLocation } from "../apps/api/src/modules/events/application/match-location.js";

const at = (latitude: number) => [{ latitude, longitude: 10, label: "x" }];

function geocoder(known: Record<string, number>) {
  const asked: string[] = [];
  return {
    asked,
    searchLocations: async (query: string) => {
      asked.push(query);
      return query in known ? at(known[query]!) : [];
    },
  };
}

test("a found address is an exact pin, searched inside the HOOMA's city first", async () => {
  const found = geocoder({ "Rue 5, Ariana": 36.8 });
  assert.deepEqual(await findMatchLocation(found, { address: "Rue 5", city: "Ariana" }), {
    latitude: 36.8,
    longitude: 10,
    approximate: false,
  });
  assert.deepEqual(found.asked, ["Rue 5, Ariana"]);
});

test("an unknown address falls back to the HOOMA's area, then city, marked approximate", async () => {
  const found = geocoder({ "Menzah 6, Ariana": 36.85 });
  const spot = await findMatchLocation(found, {
    address: "behind the bakery",
    area: "Menzah 6",
    city: "Ariana",
  });
  assert.deepEqual(spot, { latitude: 36.85, longitude: 10, approximate: true });
});

test("with no HOOMA, the last part of the typed address is the area", async () => {
  const found = geocoder({ "La Marsa": 36.88 });
  const spot = await findMatchLocation(found, { address: "behind the bakery, La Marsa" });
  assert.deepEqual(spot, { latitude: 36.88, longitude: 10, approximate: true });
});

test("nothing found, or a provider that fails, pins nothing and never throws", async () => {
  assert.equal(await findMatchLocation(geocoder({}), { address: "nowhere" }), null);
  const broken = {
    searchLocations: async () => {
      throw new Error("down");
    },
  };
  assert.equal(await findMatchLocation(broken, { address: "Rue 5", city: "Ariana" }), null);
});
