import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test, { after, before } from "node:test";
import { createApp } from "../apps/api/src/bootstrap/app.js";

/** Any service the routers ask for, answering every call with what one test route needs. */
function stand(): unknown {
  return new Proxy(function () {}, {
    get: (_target, key) => (key === "then" ? undefined : stand()),
    apply: async () => ({ contentType: "image/png", sizeBytes: 1, body: new Uint8Array([1]) }),
  });
}

const services: Record<string, unknown> = {
  apiRateLimiter: {
    consume: async () => ({ allowed: true, limit: 9, remaining: 8, retryAfterSeconds: 1 }),
  },
};
const container = new Proxy(services, {
  get: (target, key) => target[String(key)] ?? stand(),
});
const app = createApp(
  {
    API_TRUST_PROXY_HOPS: 1,
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
  } as never,
  container as never,
);
let server: ReturnType<typeof app.listen>;
let origin = "";

before(async () => {
  server = app.listen(0);
  await new Promise((done) => server.once("listening", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

async function cacheControl(path: string) {
  const response = await fetch(origin + path);
  await response.arrayBuffer();
  return [response.status, response.headers.get("cache-control")];
}

test("an API answer is private unless its route says it may be cached", async () => {
  for (const [path, status] of [
    ["/api/public/v1/rides/offers/offer-1", 200],
    ["/api/public/v1/rides/offers/offer-1/photo", 200],
    ["/api/v1/rides/offers", 401],
    ["/api/public/v1/no-such-thing", 404],
  ] as const) {
    assert.deepEqual(await cacheControl(path), [status, "private, no-store"], path);
  }
});

test("routes that allow caching keep their own rule", async () => {
  assert.deepEqual(await cacheControl("/api/public/v1/banners/HOME_TOP/artwork/media-1/a.webp"), [
    200,
    "public, max-age=31536000, immutable",
  ]);
  assert.deepEqual(await cacheControl("/api/public/v1/athletes/hero/delivery"), [
    200,
    "public, max-age=60",
  ]);
});
