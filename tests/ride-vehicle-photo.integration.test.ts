import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { loadApiConfig } from "@hooma/config";
import { RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } from "@hooma/contracts/rides";
import { getDatabaseClient } from "@hooma/database";
import type { ObjectStorage, StoredObject, StoredObjectDescriptor } from "@hooma/storage";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createRideVehiclePhotoCleanupHandler } from "../apps/worker/src/rides/ride-vehicle-photo-cleanup.js";
import { OutboxRepository } from "../apps/worker/src/outbox/outbox.repository.js";
import { OutboxRunner } from "../apps/worker/src/outbox/outbox.runner.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride vehicle-photo tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  MEDIA_STORAGE_SCOPE: "development",
});
const db = getDatabaseClient();

class MemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, StoredObject>();
  readonly removedKeys: string[] = [];
  readonly putKeys: string[] = [];
  readonly failRemoveKeys = new Set<string>();
  beforePut: ((key: string) => Promise<void>) | null = null;
  failPut = false;

  async put(key: string, body: Uint8Array, contentType: string): Promise<StoredObjectDescriptor> {
    this.putKeys.push(key);
    await this.beforePut?.(key);
    if (this.failPut) throw new Error("expected put failure");
    const stored = {
      key,
      body: new Uint8Array(body),
      contentType,
      sizeBytes: body.byteLength,
    };
    this.objects.set(key, stored);
    return { key, contentType, sizeBytes: body.byteLength };
  }

  async get(key: string): Promise<StoredObject> {
    const object = this.objects.get(key);
    if (!object) throw new Error("object not found");
    return object;
  }

  async remove(key: string): Promise<void> {
    if (this.failRemoveKeys.has(key)) throw new Error("expected remove failure");
    this.removedKeys.push(key);
    this.objects.delete(key);
  }
}

async function register(base: string, username: string) {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie, userId: credential.userId };
}

function jsonHeaders(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

function imageHeaders(cookie: string, contentType: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": contentType };
}

function futureDate(minutesFromNow: number) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

async function createRideOffer(base: string, cookie: string): Promise<string> {
  const response = await fetch(`${base}/api/v1/rides/offers`, {
    method: "POST",
    headers: jsonHeaders(cookie),
    body: JSON.stringify({
      destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
      originAreaLabel: "Lac 2",
      departureAt: futureDate(90),
      totalSeats: 2,
      vehicleMake: "Dacia",
      vehicleModel: "Sandero",
      vehicleColor: "White",
    }),
  });
  assert.equal(response.status, 201);
  return ((await response.json()) as { id: string }).id;
}

test("Ride vehicle-photo upload, delivery, replacement and cleanup stay Ride-owned", async () => {
  const storage = new MemoryObjectStorage();
  const png = new Uint8Array(
    await sharp({ create: { width: 24, height: 12, channels: 3, background: "#234567" } })
      .png()
      .toBuffer(),
  );
  const webp = new Uint8Array(await sharp(png).webp().toBuffer());
  const jpeg = new Uint8Array(await sharp(png).jpeg().withMetadata({ orientation: 6 }).toBuffer());
  const container = createContainer(config, { objectStorage: storage });
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const createdUserIds: string[] = [];
  let rideOfferId: string | null = null;
  let raceOfferId: string | null = null;
  let releaseConcurrentUpload: (() => void) | null = null;

  try {
    const suffix = Date.now().toString(36);
    const driver = await register(base, `ride_photo_driver_${suffix}`);
    const outsider = await register(base, `ride_photo_outsider_${suffix}`);
    createdUserIds.push(driver.userId, outsider.userId);
    rideOfferId = await createRideOffer(base, driver.cookie);

    const missingPhoto = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}/photo`);
    assert.equal(missingPhoto.status, 404);
    // Existing stored objects are read unchanged; E2A validates new uploads only.
    const legacyKey = "ride-offer-vehicles/" + rideOfferId + "/legacy-photo";
    const legacyBytes = Uint8Array.of(1, 2, 3);
    await storage.put(legacyKey, legacyBytes, "image/png");
    await db.rideOfferVehiclePhoto.create({
      data: {
        id: "legacy-photo-" + rideOfferId,
        rideOfferId,
        objectKey: legacyKey,
        contentType: "image/png",
        sizeBytes: legacyBytes.byteLength,
      },
    });
    const legacyRead = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}/photo`);
    assert.equal(legacyRead.status, 200);
    assert.deepEqual(new Uint8Array(await legacyRead.arrayBuffer()), legacyBytes);
    const legacyDelete = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "DELETE",
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(legacyDelete.status, 204);
    const runner = new OutboxRunner(
      new OutboxRepository(db),
      new Map([
        [RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC, createRideVehiclePhotoCleanupHandler(db, storage)],
      ]),
    );
    assert.deepEqual(await runner.runOnce(), {
      claimed: 1,
      delivered: 1,
      retried: 0,
      failed: 0,
    });
    assert.equal(storage.objects.size, 0);
    storage.putKeys.length = 0;
    storage.removedKeys.length = 0;
    const outboxRowsBeforeRejectedUploads = await db.outboxEvent.count({
      where: { topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC },
    });

    const unauthenticatedUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: { origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: Uint8Array.of(1, 2, 3),
    });
    assert.equal(unauthenticatedUpload.status, 401);

    const nonOwnerUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(outsider.cookie, "image/png"),
      body: Uint8Array.of(1, 2, 3),
    });
    assert.equal(nonOwnerUpload.status, 403);
    assert.equal(storage.objects.size, 0);

    const invalidTypeUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "text/plain"),
      body: Uint8Array.of(1, 2, 3),
    });
    assert.equal(invalidTypeUpload.status, 415);
    assert.equal(storage.objects.size, 0);

    const tooLargeUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: new Uint8Array(5 * 1024 * 1024 + 1),
    });
    assert.equal(tooLargeUpload.status, 413);
    assert.equal(storage.objects.size, 0);

    for (const [contentType, body] of [
      ["image/png", Uint8Array.of(1, 2, 3)],
      ["image/png", png.subarray(0, 40)],
      ["image/jpeg", png],
      [
        "image/png",
        new TextEncoder().encode(
          '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
        ),
      ],
      ["image/png", new Uint8Array()],
    ] as const) {
      const rejected = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
        method: "PUT",
        headers: imageHeaders(driver.cookie, contentType),
        body,
      });
      assert.equal(rejected.status, body.byteLength === 0 ? 400 : 415);
      assert.equal(storage.objects.size, 0);
      assert.equal(storage.putKeys.length, 0);
      assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);
      assert.equal(
        await db.outboxEvent.count({ where: { topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } }),
        outboxRowsBeforeRejectedUploads,
      );
    }
    const overPixels = new Uint8Array(
      await sharp({
        create: { width: 6401, height: 6250, channels: 3, background: "#101010" },
      })
        .png()
        .toBuffer(),
    );
    assert.ok(overPixels.byteLength < 5 * 1024 * 1024);
    const pixelRejected = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: overPixels,
    });
    assert.equal(pixelRejected.status, 415);
    assert.equal(storage.objects.size, 0);
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);

    storage.failPut = true;
    const failedUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    assert.equal(failedUpload.status, 503);
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);
    assert.ok(await db.rideOffer.findUnique({ where: { id: rideOfferId } }));
    const failedUploadKey = storage.putKeys.at(-1);
    assert.ok(failedUploadKey);
    assert.ok(
      await db.outboxEvent.findFirst({
        where: {
          id: failedUploadKey.split("/").at(-1),
          topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
          status: "PENDING",
        },
      }),
    );
    storage.failPut = false;

    let abandonedUploadKey: string | null = null;
    storage.beforePut = async (objectKey) => {
      abandonedUploadKey = objectKey;
      storage.failRemoveKeys.add(objectKey);
      await db.outboxEvent.update({
        where: { id: objectKey.split("/").at(-1) },
        data: { availableAt: new Date(0) },
      });
    };
    const abandonedUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    assert.equal(abandonedUpload.status, 503);
    assert.ok(abandonedUploadKey);
    assert.ok(storage.objects.has(abandonedUploadKey));
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);
    storage.beforePut = null;
    storage.failRemoveKeys.delete(abandonedUploadKey);
    assert.deepEqual(await runner.runOnce(), {
      claimed: 1,
      delivered: 1,
      retried: 0,
      failed: 0,
    });
    assert.equal(storage.objects.has(abandonedUploadKey), false);

    storage.beforePut = async (objectKey) => {
      assert.ok(
        await db.outboxEvent.findFirst({
          where: {
            id: objectKey.split("/").at(-1),
            topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
            status: "PENDING",
          },
        }),
      );
    };
    const upload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    storage.beforePut = null;
    assert.equal(upload.status, 200);
    const uploaded = (await upload.json()) as Record<string, unknown>;
    assert.equal(uploaded.rideOfferId, rideOfferId);
    assert.equal(uploaded.contentType, "image/png");
    assert.equal(uploaded.sizeBytes, png.byteLength);
    assert.equal("objectKey" in uploaded, false);

    const firstRow = await db.rideOfferVehiclePhoto.findUniqueOrThrow({ where: { rideOfferId } });
    assert.match(firstRow.objectKey, new RegExp(`^ride-offer-vehicles/${rideOfferId}/`));
    assert.equal(firstRow.contentType, "image/png");
    assert.equal(firstRow.sizeBytes, png.byteLength);
    assert.ok(storage.objects.has(firstRow.objectKey));

    await db.outboxEvent.create({
      data: {
        topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
        aggregateType: "RideOfferVehiclePhoto",
        aggregateId: rideOfferId,
        payload: {
          rideOfferId,
          photoId: firstRow.id,
          objectKey: firstRow.objectKey,
        },
      },
    });
    assert.deepEqual(await runner.runOnce(), {
      claimed: 1,
      delivered: 1,
      retried: 0,
      failed: 0,
    });
    assert.ok(storage.objects.has(firstRow.objectKey));

    const publicOffer = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}`);
    assert.equal(publicOffer.status, 200);
    const publicOfferBody = (await publicOffer.json()) as Record<string, unknown>;
    assert.equal(publicOfferBody.hasVehiclePhoto, true);
    assert.equal("objectKey" in publicOfferBody, false);

    const publicPhoto = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}/photo`);
    assert.equal(publicPhoto.status, 200);
    assert.equal(publicPhoto.headers.get("content-type"), "image/png");
    assert.deepEqual(new Uint8Array(await publicPhoto.arrayBuffer()), png);
    const putsBeforeInvalidReplacement = storage.putKeys.length;
    const removedKeysBeforeInvalidReplacement = [...storage.removedKeys];
    const outboxRowsBeforeInvalidReplacement = await db.outboxEvent.count({
      where: { topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC },
    });
    const invalidReplacement = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png.subarray(0, 40),
    });
    assert.equal(invalidReplacement.status, 415);
    assert.equal(storage.putKeys.length, putsBeforeInvalidReplacement);
    assert.deepEqual(
      await db.rideOfferVehiclePhoto.findUniqueOrThrow({ where: { rideOfferId } }),
      firstRow,
    );
    assert.deepEqual(storage.objects.get(firstRow.objectKey)?.body, png);
    assert.equal(
      await db.outboxEvent.count({ where: { topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } }),
      outboxRowsBeforeInvalidReplacement,
    );
    assert.deepEqual(storage.removedKeys, removedKeysBeforeInvalidReplacement);

    storage.failRemoveKeys.add(firstRow.objectKey);
    const replace = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/webp"),
      body: webp,
    });
    assert.equal(replace.status, 200);
    const secondRow = await db.rideOfferVehiclePhoto.findUniqueOrThrow({ where: { rideOfferId } });
    assert.notEqual(secondRow.objectKey, firstRow.objectKey);
    assert.equal(secondRow.contentType, "image/webp");
    assert.ok(storage.objects.has(secondRow.objectKey));
    assert.ok(storage.objects.has(firstRow.objectKey));

    const cleanupEvent = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
        aggregateId: rideOfferId,
        payload: {
          equals: {
            rideOfferId,
            photoId: firstRow.id,
            objectKey: firstRow.objectKey,
          },
        },
        status: "PENDING",
      },
    });
    assert.equal(
      (cleanupEvent.payload as { readonly objectKey?: unknown }).objectKey,
      firstRow.objectKey,
    );

    storage.failRemoveKeys.delete(firstRow.objectKey);
    assert.deepEqual(await runner.runOnce(), {
      claimed: 1,
      delivered: 1,
      retried: 0,
      failed: 0,
    });
    assert.equal(storage.objects.has(firstRow.objectKey), false);

    const jpegReplacement = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/jpeg"),
      body: jpeg,
    });
    assert.equal(jpegReplacement.status, 200);
    const finalRow = await db.rideOfferVehiclePhoto.findUniqueOrThrow({ where: { rideOfferId } });
    assert.equal(finalRow.contentType, "image/jpeg");
    assert.equal(finalRow.sizeBytes, jpeg.byteLength);
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 1);

    raceOfferId = await createRideOffer(base, driver.cookie);
    let markUploadWaiting!: () => void;
    let releaseUpload!: () => void;
    const uploadWaiting = new Promise<void>((resolve) => {
      markUploadWaiting = resolve;
    });
    const uploadGate = new Promise<void>((resolve) => {
      releaseUpload = resolve;
      releaseConcurrentUpload = resolve;
    });
    storage.beforePut = async () => {
      markUploadWaiting();
      await uploadGate;
    };
    const pendingUpload = fetch(`${base}/api/v1/rides/offers/${raceOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    await uploadWaiting;
    const [concurrentDeparture, racedUpload] = await Promise.all([
      fetch(`${base}/api/v1/rides/offers/${raceOfferId}/depart`, {
        method: "POST",
        headers: jsonHeaders(driver.cookie),
      }),
      (async () => {
        releaseUpload();
        releaseConcurrentUpload = null;
        return pendingUpload;
      })(),
    ]);
    assert.equal(concurrentDeparture.status, 200);
    storage.beforePut = null;
    assert.ok([200, 409].includes(racedUpload.status));
    const racedPhoto = await db.rideOfferVehiclePhoto.findUnique({
      where: { rideOfferId: raceOfferId },
    });
    const racedObjects = [...storage.objects.keys()].filter((key) =>
      key.startsWith(`ride-offer-vehicles/${raceOfferId}/`),
    );
    if (racedUpload.status === 200) {
      assert.ok(racedPhoto);
      assert.equal(racedObjects.length, 1);
    } else {
      assert.equal(racedPhoto, null);
      assert.equal(racedObjects.length, 0);
    }
    const jpegRead = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}/photo`);
    assert.equal(jpegRead.headers.get("content-type"), "image/jpeg");
    const jpegReadBytes = new Uint8Array(await jpegRead.arrayBuffer());
    assert.deepEqual(jpegReadBytes, jpeg);
    assert.equal((await sharp(jpegReadBytes).metadata()).orientation, 6);

    const deletePhoto = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "DELETE",
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(deletePhoto.status, 204);
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);
    assert.deepEqual(await runner.runOnce(), {
      claimed: 2,
      delivered: 2,
      retried: 0,
      failed: 0,
    });
    assert.equal(storage.objects.has(secondRow.objectKey), false);
    assert.equal(storage.objects.has(finalRow.objectKey), false);

    const publicOfferAfterDelete = await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}`);
    assert.equal(publicOfferAfterDelete.status, 200);
    assert.equal(
      ((await publicOfferAfterDelete.json()) as Record<string, unknown>).hasVehiclePhoto,
      false,
    );

    const finalUpload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    assert.equal(finalUpload.status, 200);
    const depart = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/depart`, {
      method: "POST",
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(depart.status, 200);
    const complete = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/complete`, {
      method: "POST",
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(complete.status, 200);

    assert.equal((await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}`)).status, 404);
    assert.equal(
      (await fetch(`${base}/api/public/v1/rides/offers/${rideOfferId}/photo`)).status,
      404,
    );
    const ownerHistory = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/history`, {
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(ownerHistory.status, 200);
    const ownerPhoto = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(ownerPhoto.status, 200);
    assert.deepEqual(new Uint8Array(await ownerPhoto.arrayBuffer()), png);
    assert.equal(
      (
        await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/history`, {
          headers: jsonHeaders(outsider.cookie),
        })
      ).status,
      404,
    );
    const closedReplacement = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: png,
    });
    assert.equal(closedReplacement.status, 409);
    const closedRemoval = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "DELETE",
      headers: jsonHeaders(driver.cookie),
    });
    assert.equal(closedRemoval.status, 409);
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 1);
  } finally {
    releaseConcurrentUpload?.();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.outboxEvent.deleteMany({ where: { topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } });
    if (rideOfferId) {
      await db.rideOfferVehiclePhoto.deleteMany({ where: { rideOfferId } });
      await db.rideMeetingPoint.deleteMany({
        where: { participation: { rideOfferId } },
      });
      await db.rideParticipation.deleteMany({ where: { rideOfferId } });
      await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      await db.rideOffer.deleteMany({ where: { id: rideOfferId } });
    }
    if (raceOfferId) {
      await db.rideOfferVehiclePhoto.deleteMany({ where: { rideOfferId: raceOfferId } });
      await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId: raceOfferId } });
      await db.rideOffer.deleteMany({ where: { id: raceOfferId } });
    }
    if (createdUserIds.length > 0) {
      await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  }
});

test("Ride vehicle-photo upload fails honestly when object storage is not configured", async () => {
  const container = createContainer(config, { objectStorage: null });
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const createdUserIds: string[] = [];
  let rideOfferId: string | null = null;

  try {
    const suffix = Date.now().toString(36);
    const driver = await register(base, `ride_photo_no_storage_${suffix}`);
    createdUserIds.push(driver.userId);
    rideOfferId = await createRideOffer(base, driver.cookie);

    const upload = await fetch(`${base}/api/v1/rides/offers/${rideOfferId}/photo`, {
      method: "PUT",
      headers: imageHeaders(driver.cookie, "image/png"),
      body: Uint8Array.of(1, 2, 3),
    });
    assert.equal(upload.status, 503);
    assert.equal(
      ((await upload.json()) as { error: { code: string } }).error.code,
      "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED",
    );
    assert.equal(await db.rideOfferVehiclePhoto.count({ where: { rideOfferId } }), 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    if (rideOfferId) {
      await db.rideOfferVehiclePhoto.deleteMany({ where: { rideOfferId } });
      await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      await db.rideOffer.deleteMany({ where: { id: rideOfferId } });
    }
    if (createdUserIds.length > 0) {
      await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  }
});

test("Ride V2 shares the real photo authorization, storage and cleanup path", async (t) => {
  const storage = new MemoryObjectStorage();
  const server = createApp(config, createContainer(config, { objectStorage: storage })).listen(
    0,
    "127.0.0.1",
  );
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const users: string[] = [];
  let id: string | undefined;
  t.after(async () => {
    try {
      if (id) {
        await db.outboxEvent.deleteMany({
          where: { aggregateId: id, topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC },
        });
        await db.rideOffer.delete({ where: { id } });
      }
      await db.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  const suffix = Date.now().toString(36);
  const owner = await register(base, `v2_photo_owner_${suffix}`);
  const outsider = await register(base, `v2_photo_other_${suffix}`);
  users.push(owner.userId, outsider.userId);
  const create = await fetch(`${base}/api/v1/rides/v2/offers`, {
    method: "POST",
    headers: jsonHeaders(owner.cookie),
    body: JSON.stringify({
      productId: "ON_MY_WAY",
      compensationTerms: { type: "FREE" },
      destination: { type: "CUSTOM", customDestinationLabel: "Fixture venue" },
      originAreaLabel: "Fixture area",
      departureAt: futureDate(80),
      totalSeats: 2,
    }),
  });
  assert.equal(create.status, 201, await create.clone().text());
  id = ((await create.json()) as { id: string }).id;
  const path = `${base}/api/v1/rides/offers/${id}/photo`;
  const publicPhoto = `${base}/api/public/v1/rides/offers/${id}/photo`;
  const png = new Uint8Array(
    await sharp({ create: { width: 40, height: 25, channels: 3, background: "#173655" } })
      .png()
      .toBuffer(),
  );
  const upload = (cookie: string) =>
    fetch(path, { method: "PUT", headers: imageHeaders(cookie, "image/png"), body: png });
  assert.equal((await upload(outsider.cookie)).status, 403);
  assert.equal(storage.objects.size, 0);
  assert.equal((await upload(owner.cookie)).status, 200);
  const delivered = await fetch(publicPhoto);
  assert.equal(delivered.status, 200);
  assert.deepEqual(new Uint8Array(await delivered.arrayBuffer()), png);
  assert.equal(
    (await fetch(path, { method: "DELETE", headers: jsonHeaders(outsider.cookie) })).status,
    403,
  );
  assert.equal(
    (await fetch(path, { method: "DELETE", headers: jsonHeaders(owner.cookie) })).status,
    204,
  );
  const runner = new OutboxRunner(
    new OutboxRepository(db),
    new Map([
      [RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC, createRideVehiclePhotoCleanupHandler(db, storage)],
    ]),
  );
  assert.deepEqual(await runner.runOnce(), { claimed: 1, delivered: 1, retried: 0, failed: 0 });
  assert.equal(storage.objects.size, 0);
  assert.equal((await fetch(publicPhoto)).status, 404);
});
