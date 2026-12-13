import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { loadApiConfig } from "@hooma/config";
import { WATCH_CULTURAL_POSTER_RECONCILE_TOPIC } from "@hooma/contracts/events";
import { getDatabaseClient } from "@hooma/database";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { watchCulturalPosterPath } from "../apps/api/src/modules/events/application/watch-cultural-poster.service.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import { PrismaWatchCulturalPosterRepository } from "../apps/api/src/modules/events/infrastructure/prisma-watch-cultural-poster.repository.js";

const db = getDatabaseClient();

async function fixture() {
  const user = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `watch-cultural-poster-${randomUUID()}`,
      name: "Cultural Poster Place",
      address: "1 Poster Street",
      moderationStatus: "APPROVED",
      suggestedByUserId: user.id,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      placeId: place.id,
      createdByUserId: user.id,
      type: "WATCH",
      title: "Cultural night",
      startsAt: new Date(Date.now() + 60_000),
    },
  });
  await db.watchCulturalEventDetails.create({
    data: { eventId: event.id, culturalCategory: "MUSIC", imageUrl: null },
  });
  await db.eventChatRoom.create({
    data: {
      eventId: event.id,
      opensAt: new Date(event.startsAt.getTime() - 24 * 60 * 60_000),
      closesAt: new Date(event.startsAt.getTime() + 24 * 60 * 60_000),
    },
  });
  const cleanup = async () => {
    await db.outboxEvent.deleteMany({ where: { aggregateId: event.id } });
    await db.event.delete({ where: { id: event.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.delete({ where: { id: user.id } });
  };
  return { event, cleanup };
}

function descriptor(eventId: string) {
  const mediaId = randomUUID();
  return {
    eventId,
    mediaId,
    objectKey: buildMediaObjectKey({
      scope: "staging",
      namespace: "WATCH_MEDIA",
      ownerId: eventId,
      mediaId,
      variant: "master",
    }),
    contentType: "image/webp" as const,
    sizeBytes: 31,
  };
}

test("cultural poster adoption consumes an exact intent and defers replaced-object cleanup", async () => {
  const f = await fixture();
  const repository = new PrismaWatchCulturalPosterRepository(db);
  const first = descriptor(f.event.id);
  const second = descriptor(f.event.id);
  try {
    await repository.prepare(first);
    const intent = await db.outboxEvent.findUniqueOrThrow({ where: { id: first.mediaId } });
    assert.equal(intent.topic, WATCH_CULTURAL_POSTER_RECONCILE_TOPIC);
    assert.equal(intent.aggregateType, "WatchCulturalEventDetails");
    assert.deepEqual(intent.payload, {
      eventId: first.eventId,
      mediaId: first.mediaId,
      objectKey: first.objectKey,
    });
    await repository.adopt(first);
    assert.equal(await db.outboxEvent.findUnique({ where: { id: first.mediaId } }), null);
    let row = await db.watchCulturalEventDetails.findUniqueOrThrow({
      where: { eventId: f.event.id },
    });
    assert.equal(row.imageUrl, watchCulturalPosterPath(f.event.id, first.mediaId));
    assert.equal(row.posterMediaId, first.mediaId);
    assert.equal(row.posterObjectKey, first.objectKey);
    assert.equal(row.posterContentType, "image/webp");
    assert.equal(row.posterSizeBytes, 31);

    await repository.prepare(second);
    await repository.adopt(second);
    const replacementCleanup = await db.outboxEvent.findUniqueOrThrow({
      where: { id: first.mediaId },
    });
    assert.equal(replacementCleanup.topic, WATCH_CULTURAL_POSTER_RECONCILE_TOPIC);
    assert.deepEqual(replacementCleanup.payload, {
      eventId: first.eventId,
      mediaId: first.mediaId,
      objectKey: first.objectKey,
    });

    assert.ok(await repository.remove(f.event.id));
    row = await db.watchCulturalEventDetails.findUniqueOrThrow({
      where: { eventId: f.event.id },
    });
    assert.equal(row.imageUrl, null);
    assert.equal(row.posterMediaId, null);
    assert.equal(row.posterObjectKey, null);
    assert.equal(row.posterContentType, null);
    assert.equal(row.posterSizeBytes, null);
    assert.equal(
      (await db.outboxEvent.findUniqueOrThrow({ where: { id: second.mediaId } })).topic,
      WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
    );
  } finally {
    await f.cleanup();
  }
});

test("cultural poster adoption rejects a claimed or expired upload intent", async () => {
  const f = await fixture();
  const repository = new PrismaWatchCulturalPosterRepository(db);
  const input = descriptor(f.event.id);
  try {
    await repository.prepare(input);
    await db.outboxEvent.update({
      where: { id: input.mediaId },
      data: { claimedAt: new Date() },
    });
    await assert.rejects(repository.adopt(input), /missing, claimed, expired, or changed/);
    const row = await db.watchCulturalEventDetails.findUniqueOrThrow({
      where: { eventId: f.event.id },
    });
    assert.equal(row.posterMediaId, null);
  } finally {
    await f.cleanup();
  }
});

test("an external cultural poster update clears managed identity and schedules exact cleanup", async () => {
  const f = await fixture();
  const posters = new PrismaWatchCulturalPosterRepository(db);
  const events = new PrismaEventRepository(db);
  const input = descriptor(f.event.id);
  try {
    await posters.prepare(input);
    await posters.adopt(input);

    const updated = await events.update(f.event.id, {
      watch: {
        kind: "CULTURAL",
        culturalCategory: "ART",
        imageUrl: "https://images.example.test/cultural-poster.jpg",
      },
    });

    assert.equal(updated.watchDetails?.kind, "CULTURAL");
    assert.equal(updated.watchDetails?.imageUrl, "https://images.example.test/cultural-poster.jpg");
    const row = await db.watchCulturalEventDetails.findUniqueOrThrow({
      where: { eventId: f.event.id },
    });
    assert.equal(row.posterMediaId, null);
    assert.equal(row.posterObjectKey, null);
    assert.equal(row.posterContentType, null);
    assert.equal(row.posterSizeBytes, null);
    assert.deepEqual(
      (await db.outboxEvent.findUniqueOrThrow({ where: { id: input.mediaId } })).payload,
      { eventId: input.eventId, mediaId: input.mediaId, objectKey: input.objectKey },
    );
  } finally {
    await f.cleanup();
  }
});

test("cultural poster HTTP upload and public content preserve authorization, URL identity and bytes", async () => {
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl);
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const storage: ObjectStorage = {
    put: async (key, body, contentType) => {
      objects.set(key, { body: new Uint8Array(body), contentType });
      return { key, contentType, sizeBytes: body.byteLength };
    },
    get: async (key) => {
      const object = objects.get(key);
      assert.ok(object);
      return { key, ...object, sizeBytes: object.body.byteLength };
    },
    remove: async (key) => {
      objects.delete(key);
    },
  };
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:56379",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: "watch-poster-test-token",
    MEDIA_STORAGE_SCOPE: "staging",
  });
  const container = createContainer(config, { objectStorage: storage });
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  let userId = "";
  let placeId = "";
  let eventId = "";
  try {
    const username = `watchposter${randomUUID().replaceAll("-", "")}`;
    const registration = await fetch(`${base}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({
        loginUsername: username,
        displayUsername: username,
        displayName: "Watch Poster Owner",
        password: "correct horse battery staple",
      }),
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get("set-cookie");
    assert.ok(cookie);
    userId = (await db.webCredential.findUniqueOrThrow({ where: { loginUsername: username } }))
      .userId;
    const place = await db.place.create({
      data: {
        slug: `watch-poster-http-${randomUUID()}`,
        name: "Poster HTTP Place",
        address: "2 Poster Street",
        moderationStatus: "APPROVED",
        suggestedByUserId: userId,
      },
    });
    placeId = place.id;
    await db.placeOwnership.create({
      data: { placeId, userId, verifiedByUserId: userId },
    });
    const create = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        communityId: null,
        placeId,
        type: "WATCH",
        title: "HTTP cultural night",
        startsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        waitlistEnabled: true,
        entryFeeMinor: 0,
        currency: "TND",
        play: null,
        watch: { kind: "CULTURAL", culturalCategory: "MUSIC", imageUrl: null },
      }),
    });
    assert.equal(create.status, 201);
    eventId = ((await create.json()) as { id: string }).id;
    const image = await sharp({
      create: { width: 80, height: 120, channels: 3, background: "#43215f" },
    })
      .png()
      .toBuffer();
    const upload = await fetch(`${base}/api/v1/events/${eventId}/cultural-poster`, {
      method: "PUT",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: image,
    });
    assert.equal(upload.status, 200);
    const uploaded = (await upload.json()) as { mediaId: string; imageUrl: string };
    assert.equal(uploaded.imageUrl, watchCulturalPosterPath(eventId, uploaded.mediaId));
    const content = await fetch(`${base}${uploaded.imageUrl}`);
    assert.equal(content.status, 200);
    assert.equal(content.headers.get("content-type"), "image/webp");
    assert.equal((await sharp(Buffer.from(await content.arrayBuffer())).metadata()).format, "webp");

    const remove = await fetch(`${base}/api/v1/events/${eventId}/cultural-poster`, {
      method: "DELETE",
      headers: { cookie, origin: config.WEB_ORIGIN },
    });
    assert.equal(remove.status, 200);
    assert.equal((await fetch(`${base}${uploaded.imageUrl}`)).status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (eventId) await db.outboxEvent.deleteMany({ where: { aggregateId: eventId } });
    if (eventId) await db.event.delete({ where: { id: eventId } });
    if (placeId) await db.place.delete({ where: { id: placeId } });
    if (userId) await db.user.delete({ where: { id: userId } });
  }
});
