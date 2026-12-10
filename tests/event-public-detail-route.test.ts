import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { ApiConfig } from "@hooma/config";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import { EventError } from "../apps/api/src/modules/events/domain/event-error.js";
import type { EventService } from "../apps/api/src/modules/events/application/event.service.js";
import { createEventPublicRouter } from "../apps/api/src/modules/events/http/event.routes.js";
import type { IdentityService } from "../apps/api/src/modules/identity/application/identity.service.js";

const notFound = () => new EventError("EVENT_NOT_FOUND", "Event not found");
const service = {
  async getPublicEvent(id: string) {
    if (id !== "watch-1") throw notFound();
    return { id, type: "WATCH" };
  },
  async getVisible(id: string, userId: string) {
    if (id === "watch-1") return { id, type: "WATCH" };
    if (id === "play-1" && userId === "player") return { id, type: "PLAY" };
    throw notFound();
  },
} as unknown as EventService;
const identity = {
  async resolveTelegram() {
    return { kind: "none" };
  },
  async resolveWebSession(raw: string | undefined) {
    return raw === "player" || raw === "banned" ? raw : null;
  },
  async moderationStatus(userId: string) {
    return { isDisabled: false, isBanned: userId === "banned" };
  },
} as unknown as IdentityService;
const config = { SESSION_COOKIE_NAME: "sid" } as ApiConfig;

test("one public detail request serves a signed-in viewer's Play game, with guest and moderation boundaries intact", async () => {
  const app = express();
  app.use("/events", createEventPublicRouter(service, {} as never, {} as never, identity, config));
  app.use(errorHandler as never);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/events`;
  const get = (id: string, sid?: string) =>
    fetch(`${base}/${id}`, sid ? { headers: { cookie: `sid=${sid}` } } : {});
  try {
    assert.equal((await get("watch-1")).status, 200, "guests read public Watch events");
    assert.equal((await get("play-1")).status, 404, "guests never read a Play game");
    const own = await get("play-1", "player");
    assert.equal(own.status, 200, "a signed-in viewer reads their Play game in one request");
    assert.equal(own.headers.get("cache-control"), "private, no-store");
    assert.equal(
      (await get("play-2", "player")).status,
      404,
      "a Play game they cannot see stays 404",
    );
    assert.equal(
      (await get("play-1", "banned")).status,
      404,
      "a banned account stays on the guest path",
    );
  } finally {
    server.close();
  }
});
