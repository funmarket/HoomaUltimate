import assert from "node:assert/strict";
import test from "node:test";
import { countryTimeZones, resolveCountryTimeZone } from "@hooma/contracts/time/iana-time-zone";
import { venuePlaceSuggestionSchema, type PlaceSuggestionInput } from "@hooma/contracts/places";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import type { PlaceRepository } from "../apps/api/src/modules/places/application/place.repository.js";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";

test("physical countries use their single IANA zone regardless of device alias", () => {
  assert.deepEqual(countryTimeZones("TN"), ["Africa/Tunis"]);
  assert.equal(resolveCountryTimeZone("TN", "Africa/Lagos"), "Africa/Tunis");
  assert.equal(resolveCountryTimeZone("TN"), "Africa/Tunis");
  assert.equal(resolveCountryTimeZone("NG", "Africa/Tunis"), "Africa/Lagos");
  assert.equal(resolveCountryTimeZone("FR", "America/New_York"), "Europe/Paris");
});

test("multi-zone countries require a compatible explicit or suggested choice", () => {
  assert.ok(countryTimeZones("US").length > 1);
  assert.equal(resolveCountryTimeZone("US"), null);
  assert.equal(resolveCountryTimeZone("US", "Africa/Lagos"), null);
  assert.equal(resolveCountryTimeZone("US", "America/New_York"), "America/New_York");
  assert.equal(resolveCountryTimeZone(""), null);
});

test("Venue registration derives its single-zone territory on the server before writing", async () => {
  const writes: PlaceSuggestionInput[] = [];
  const repository = {
    suggest: async (_userId: string, input: PlaceSuggestionInput) => {
      writes.push(input);
    },
  } as unknown as PlaceRepository;
  const places = new PlaceService(repository, {} as PlatformAdminAccessPort, {
    resolve: async (url) => url,
  });
  const input = venuePlaceSuggestionSchema.parse({
    intent: "VENUES",
    name: "Test court",
    address: "Test street",
    countryCode: "TN",
    submissionOrigin: "OWNER",
    phone: "+21622123456",
    imageUrls: [],
  });
  await places.suggest("owner", input);
  assert.deepEqual(writes[0]?.venueLocation, { countryCode: "TN", timezone: "Africa/Tunis" });
  await assert.rejects(places.suggest("owner", { ...input, countryCode: "US" }), {
    code: "PLACE_VENUE_TIMEZONE_REQUIRED",
  });
  assert.equal(writes.length, 1);
});
