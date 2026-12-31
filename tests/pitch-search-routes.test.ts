import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";
import type { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import type { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { createPitchPublicRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";

test("public Pitch keeps the approved list route and exposes bounded availability search", async () => {
  const calls: string[] = [];
  const reader = {
    async listApproved(origin?: string) {
      calls.push(origin ? `list:${origin}` : "list");
      return [{ id: "legacy-pitch" }];
    },
    async getApproved(placeId: string) {
      calls.push(`detail:${placeId}`);
      return { id: placeId };
    },
  } as unknown as ApprovedPitchReader;
  const search = {
    async search(query: { date: string; limit: number }) {
      calls.push(`search:${query.date}:${query.limit}:${"placeId" in query ? query.placeId : ""}`);
      return { items: [], nextCursor: null };
    },
  } as unknown as PitchSearchService;
  const app = express();
  const bookingCalls: unknown[] = [];
  const bookings = {
    async getQuote(placeId: string, resourceId: string, request: unknown) {
      bookingCalls.push([placeId, resourceId, request]);
      return {
        placeId,
        resourceId,
        startsAt: "2030-03-04T09:00:00.000Z",
        endsAt: "2030-03-04T10:00:00.000Z",
        durationMinutes: 60,
        amountMinor: 0,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      };
    },
  } as unknown as PitchBookingService;
  app.use(express.json());
  app.use(createPitchPublicRouter(reader, search, bookings));
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      next: express.NextFunction,
    ) => {
      void next;
      response.status(400).json({ error: error instanceof Error ? error.message : "bad request" });
    },
  );

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    assert.deepEqual(await (await fetch(base)).json(), [{ id: "legacy-pitch" }]);
    assert.equal((await fetch(`${base}?submissionOrigin=FANHUB`)).status, 200);
    assert.equal((await fetch(`${base}?submissionOrigin=INVALID`)).status, 400);
    assert.deepEqual(await (await fetch(`${base}/search?date=2030-03-04&limit=5`)).json(), {
      items: [],
      nextCursor: null,
    });
    const nearby = await fetch(`${base}/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ date: "2030-03-04", lat: 0, lng: 0, radiusKm: 25 }),
    });
    assert.equal(nearby.status, 200);
    assert.equal(nearby.headers.get("cache-control"), "private, no-store");
    await fetch(`${base}/search?date=2030-03-04&placeId=place-1`);
    assert.equal(
      (
        await fetch(`${base}/search`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ date: "2030-03-04", lat: 91, lng: 0, radiusKm: 25 }),
        })
      ).status,
      400,
    );
    assert.equal((await fetch(`${base}/search?date=2030-03-04&lat=36`)).status, 400);
    const quote = await fetch(`${base}/place-1/resources/field-1/quote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ startsAt: "2030-03-04T09:00:00.000Z", durationMinutes: 60 }),
    });
    assert.equal(quote.status, 200);
    assert.deepEqual(bookingCalls, [
      ["place-1", "field-1", { startsAt: "2030-03-04T09:00:00.000Z", durationMinutes: 60 }],
    ]);
    assert.deepEqual(calls, [
      "list",
      "list:FANHUB",
      "search:2030-03-04:5:",
      "search:2030-03-04:25:",
      "search:2030-03-04:25:place-1",
    ]);
  } finally {
    server.close();
  }
});
