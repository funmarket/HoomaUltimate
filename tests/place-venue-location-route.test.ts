import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import type { PlaceMediaService } from "../apps/api/src/modules/places/application/place-media.service.js";
import { createPlacesMemberRouter } from "../apps/api/src/modules/places/http/place.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("Places venue-location route validates and delegates to the Places service", async () => {
  const calls: Array<{ userId: string; placeId: string; input: unknown }> = [];
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "verified-owner" } as never;
    next();
  });
  const service = {
    async updateVenueLocation(userId: string, placeId: string, input: unknown) {
      calls.push({ userId, placeId, input });
      return { countryCode: "TN", timezone: "Africa/Tunis" };
    },
  } as unknown as PlaceService;
  app.use(createPlacesMemberRouter(service, {} as PlaceMediaService));
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => response.status(400).json({ error: error instanceof Error ? error.message : "unknown" }),
  );

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(`http://127.0.0.1:${address.port}/place-1/venue-location`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ countryCode: "TN", timezone: "Africa/Tunis" }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { countryCode: "TN", timezone: "Africa/Tunis" });
    assert.deepEqual(calls, [
      {
        userId: "verified-owner",
        placeId: "place-1",
        input: { countryCode: "TN", timezone: "Africa/Tunis" },
      },
    ]);

    const invalid = await fetch(`http://127.0.0.1:${address.port}/place-1/venue-location`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ countryCode: "ZZ", timezone: "Africa/Tunis" }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(calls.length, 1);
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
});

test("venue location contracts: onlyIfUnset needs a full pair, and only owners register with a zone", async () => {
  const { placeVenueLocationUpdateSchema } = await import("@hooma/contracts/places");
  const { pitchPlaceSuggestionSchema } = await import("@hooma/contracts/pitch");
  assert.equal(
    placeVenueLocationUpdateSchema.safeParse({
      countryCode: "TN",
      timezone: "Africa/Tunis",
      onlyIfUnset: true,
    }).success,
    true,
  );
  assert.equal(
    placeVenueLocationUpdateSchema.safeParse({
      countryCode: null,
      timezone: null,
      onlyIfUnset: true,
    }).success,
    false,
  );
  const base = {
    place: {
      name: "Pitch",
      address: "1 Road",
      phone: "+216 71 123 456",
      submissionOrigin: "OWNER" as const,
    },
  };
  const venueLocation = { countryCode: "TN", timezone: "Africa/Tunis" };
  assert.equal(pitchPlaceSuggestionSchema.safeParse({ ...base, venueLocation }).success, true);
  assert.equal(
    pitchPlaceSuggestionSchema.safeParse({
      ...base,
      place: { ...base.place, submissionOrigin: "FANHUB" },
      venueLocation,
    }).success,
    false,
  );
  assert.equal(
    pitchPlaceSuggestionSchema.safeParse({
      ...base,
      venueLocation: { countryCode: "TN", timezone: "Mars/Olympus" },
    }).success,
    false,
  );
});

test("new Pitch requires a venue phone for both origins; ordinary Place suggestions stay compatible", async () => {
  const { pitchPlaceSuggestionSchema } = await import("@hooma/contracts/pitch");
  const { placeSuggestionSchema } = await import("@hooma/contracts/places");
  for (const submissionOrigin of ["OWNER", "FANHUB"] as const) {
    const place = { name: "Pitch", address: "1 Road", submissionOrigin };
    assert.equal(pitchPlaceSuggestionSchema.safeParse({ place }).success, false);
    assert.equal(
      pitchPlaceSuggestionSchema.safeParse({ place: { ...place, phone: " " } }).success,
      false,
    );
    assert.equal(
      pitchPlaceSuggestionSchema.safeParse({ place: { ...place, phone: "letters" } }).success,
      false,
    );
    assert.equal(
      pitchPlaceSuggestionSchema.safeParse({ place: { ...place, phone: "+216 71 123 456" } })
        .success,
      true,
    );
    assert.equal(placeSuggestionSchema.safeParse(place).success, true);
  }
});
