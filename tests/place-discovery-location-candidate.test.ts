import assert from "node:assert/strict";
import test from "node:test";
import { reconcilePlaceLocations } from "../packages/frontend/src/places/place-discovery.ts";

test("canonical Place search candidates carry the saved city, ISO country, and neighborhood", () => {
  const candidates = reconcilePlaceLocations(
    [
      {
        id: "canonical-place",
        name: "El Menzah Pitch",
        address: "7 Stadium Road",
        city: "Tunis",
        countryCode: "TN",
        houma: "El Menzah",
        latitude: 36.84,
        longitude: 10.16,
        images: [],
        imageUrl: null,
        description: null,
        phone: null,
        email: null,
        websiteUrl: null,
        category: "Football pitch",
        menuItems: [],
        submissionOrigin: "FANHUB",
        slug: "el-menzah-pitch",
        timezone: "Africa/Tunis",
      },
    ],
    "El Menzah",
    [],
  );
  assert.equal(candidates.length, 1);
  const candidate = candidates[0];
  assert.ok(candidate && "canonicalPlace" in candidate);
  assert.deepEqual(candidate.canonicalPlace, {
    id: "canonical-place",
    name: "El Menzah Pitch",
    city: "Tunis",
    countryCode: "TN",
    houma: "El Menzah",
  });
});
