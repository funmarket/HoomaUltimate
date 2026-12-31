import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import type { PlaceMediaService } from "../apps/api/src/modules/places/application/place-media.service.js";
import { createPlacesMemberRouter } from "../apps/api/src/modules/places/http/place.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("My Places uses only the session account and private cache policy", async () => {
  const calls: unknown[] = [];
  const app = express();
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member" } as never;
    next();
  });
  const service = {
    async listMine(userId: string, after?: string) {
      calls.push({ userId, after });
      return { items: [], nextCursor: null };
    },
  } as unknown as PlaceService;
  app.use(createPlacesMemberRouter(service, {} as PlaceMediaService));
  app.use(
    (_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
      res.status(400).end(),
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/mine`;
    const response = await fetch(base + "?after=place-1");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { items: [], nextCursor: null });
    assert.deepEqual(calls, [{ userId: "member", after: "place-1" }]);
    assert.equal((await fetch(base + "?userId=other")).status, 400);
    assert.equal(calls.length, 1);
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  }
});
