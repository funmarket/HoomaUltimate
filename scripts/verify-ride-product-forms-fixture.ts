// Seed disposable data for the actual R08 browser run. Never point this script at shared data.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient, type Prisma } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const dbUrl = new URL(process.env.DATABASE_URL ?? "");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(dbUrl.hostname, "127.0.0.1");
assert.equal(dbUrl.pathname, "/r08_fixture");
assert.equal(new URL(process.env.REDIS_URL ?? "").hostname, "127.0.0.1");
const origin = process.env.WEB_ORIGIN;
const apiUrl = new URL(process.env.R08_FIXTURE_API_URL ?? "http://127.0.0.1:3828");
assert(origin);
assert.equal(new URL(origin).hostname, "127.0.0.1");
assert.equal(apiUrl.hostname, "127.0.0.1");
const password = process.env.R08_FIXTURE_PASSWORD;
const fixtureFile = process.env.R08_FIXTURE_FILE;
assert(password && fixtureFile);

const config = loadApiConfig({ ...process.env, MEDIA_STORAGE_SCOPE: "development" });
type Stored = { key: string; body: Uint8Array; contentType: string; sizeBytes: number };
const stored = new Map<string, Stored>();
const container = createContainer(config, {
  objectStorage: {
    async put(key: string, body: Uint8Array, contentType: string) {
      const item = { key, body: body.slice(), contentType, sizeBytes: body.byteLength };
      stored.set(key, item);
      return item;
    },
    async get(key: string) {
      const item = stored.get(key);
      assert(item, "Only objects actually uploaded through the real API exist");
      return item;
    },
    async remove(key: string) {
      stored.delete(key);
    },
  },
});
await new Promise<void>((resolve) =>
  createApp(config, container).listen(Number(apiUrl.port), apiUrl.hostname, resolve),
);
const db = getDatabaseClient();
async function register(username: string) {
  const response = await fetch(new URL("/api/public/v1/auth/register", apiUrl), {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      loginUsername: username,
      displayUsername: username,
      displayName: username,
      password,
    }),
  });
  assert.equal(response.status, 201, await response.clone().text());
  return db.webCredential.findUniqueOrThrow({ where: { loginUsername: username } });
}
const owner = await register("r08owner");
const member = await register("r08member");
await register("r08outsider");
async function place(name: string, override: Partial<Prisma.PlaceUncheckedCreateInput> = {}) {
  return db.place.create({
    data: {
      name,
      slug: randomUUID(),
      address: "Disposable R08 venue",
      suggestedByUserId: owner.userId,
      latitude: 36.8,
      longitude: 10.18,
      moderationStatus: "APPROVED",
      ...override,
    },
  });
}
const pitch = await place("R08 Test Pitch", {
  capabilities: {
    create: { kind: "PITCH", status: "APPROVED", currency: "TND", hourlyRateMinor: 1000 },
  },
});
const stadium = await place("R08 Test Stadium", {
  capabilities: {
    create: {
      kind: "STADIUM",
      status: "APPROVED",
      reviewedAt: new Date(),
      reviewedByUserId: owner.userId,
      summary: "Disposable moderation approval",
    },
  },
});
const regular = await place("R08 Test Public Stop");
const stale = await place("R08 Test Stale Place");
const archived = await place("R08 Test Archived Place", { archivedAt: new Date() });
const community = await db.community.create({
  data: {
    slug: randomUUID(),
    name: "R08 Fixture HOOMA",
    createdByUserId: owner.userId,
    visibility: "PRIVATE",
    memberships: { create: [{ userId: owner.userId, role: "FOUNDER" }, { userId: member.userId }] },
  },
});
async function event(title: string, placeId: string) {
  return db.event.create({
    data: {
      title,
      placeId,
      type: "WATCH",
      watchDetails: { create: { teamOneName: "R08 Fixture One", teamTwoName: "R08 Fixture Two" } },
      status: "PUBLISHED",
      startsAt: new Date(Date.now() + 5 * 3600_000),
      createdByUserId: owner.userId,
    },
  });
}
const match = await event("R08 Fixture Home Match", pitch.id);
const otherMatch = await event("R08 Fixture Other Match", stadium.id);
const unexpectedBefore = (await db.rideOffer.count()) + (await db.rideRequest.count());
assert.equal(unexpectedBefore, 0, "Only a fresh local database may be used");
await writeFile(
  fixtureFile,
  JSON.stringify({
    ownerId: owner.userId,
    pitch: { id: pitch.id, name: pitch.name },
    stadium: { id: stadium.id, name: stadium.name },
    regular: { id: regular.id, name: regular.name },
    stale: { id: stale.id, name: stale.name },
    archived: { id: archived.id, name: archived.name },
    community: { id: community.id, name: community.name },
    match: { id: match.id, title: match.title },
    otherMatch: { id: otherMatch.id, title: otherMatch.title },
    start: new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 16),
    expires: new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16),
  }),
);
console.log(JSON.stringify({ ready: true, fixture: fixtureFile }));
