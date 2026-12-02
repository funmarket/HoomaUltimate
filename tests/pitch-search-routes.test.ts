import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";
import type { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import { createPitchPublicRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";

test("public Pitch keeps the approved list route and exposes bounded availability search", async () => {
  const calls: string[] = [];
  const reader = {
    async listApproved() {
      calls.push("list");
      return [{ id: "legacy-pitch" }];
    },
    async getApproved(placeId: string) {
      calls.push(`detail:${placeId}`);
      return { id: placeId };
    },
  } as unknown as ApprovedPitchReader;
  const search = {
    async search(query: { date: string; limit: number }) {
      calls.push(`search:${query.date}:${query.limit}`);
      return { items: [], nextCursor: null };
    },
  } as unknown as PitchSearchService;
  const app = express();
  app.use(createPitchPublicRouter(reader, search));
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
    assert.deepEqual(await (await fetch(`${base}/search?date=2030-03-04&limit=5`)).json(), {
      items: [],
      nextCursor: null,
    });
    assert.equal((await fetch(`${base}/search?date=2030-03-04&lat=36`)).status, 400);
    assert.deepEqual(calls, ["list", "search:2030-03-04:5"]);
  } finally {
    server.close();
  }
});
