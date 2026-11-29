import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { WatchCulturalPosterService } from "../apps/api/src/modules/events/application/watch-cultural-poster.service.js";
import type {
  WatchCulturalPosterDescriptor,
  WatchCulturalPosterRepository,
} from "../apps/api/src/modules/events/application/watch-cultural-poster.repository.js";

function fixture() {
  let current: WatchCulturalPosterDescriptor | null = null;
  const prepared: WatchCulturalPosterDescriptor[] = [];
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const authorization: string[] = [];
  const repository: WatchCulturalPosterRepository = {
    prepare: async (input) => {
      prepared.push(input);
    },
    adopt: async (input) => {
      current = input;
    },
    current: async (eventId, mediaId) =>
      current?.eventId === eventId && current.mediaId === mediaId ? current : null,
    remove: async (eventId) => {
      if (current?.eventId !== eventId) return false;
      current = null;
      return true;
    },
  };
  const storage: ObjectStorage = {
    put: async (key, body, contentType) => {
      assert.equal(prepared.length, 1, "durable intent must precede object storage PUT");
      objects.set(key, { body, contentType });
      return { key, contentType, sizeBytes: body.byteLength };
    },
    get: async (key) => {
      const object = objects.get(key);
      if (!object) throw new Error("missing");
      return { key, ...object, sizeBytes: object.body.byteLength };
    },
    remove: async (key) => {
      objects.delete(key);
    },
  };
  const service = new WatchCulturalPosterService(
    {
      requireCulturalManage: async (userId, eventId) => {
        authorization.push(`manage:${userId}:${eventId}`);
      },
      requirePublicCultural: async (eventId) => {
        authorization.push(`public:${eventId}`);
      },
    },
    repository,
    storage,
    "staging",
  );
  return { service, prepared, objects, authorization, current: () => current };
}

async function posterPng(): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({
      create: { width: 120, height: 180, channels: 3, background: "#4f2a72" },
    })
      .png()
      .toBuffer(),
  );
}

test("Watch cultural poster upload authorizes its owner and stores one scoped WebP master", async () => {
  const { service, prepared, objects, authorization } = fixture();

  const { mediaId, imageUrl } = await service.upload(
    "creator-1",
    "event-1",
    await posterPng(),
    "image/png",
  );

  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "WATCH_MEDIA",
    ownerId: "event-1",
    mediaId,
    variant: "master",
  });
  assert.deepEqual(authorization, ["manage:creator-1:event-1"]);
  assert.equal(prepared[0]?.objectKey, key);
  assert.equal(prepared[0]?.contentType, "image/webp");
  assert.equal(objects.size, 1);
  assert.equal(imageUrl, `/api/public/v1/events/event-1/cultural-poster/${mediaId}`);
  assert.equal((await sharp(await service.content("event-1", mediaId)).metadata()).format, "webp");
  assert.deepEqual(authorization, ["manage:creator-1:event-1", "public:event-1"]);
});

test("Watch cultural poster rejects invalid bytes before preparing storage", async () => {
  const { service, prepared, objects } = fixture();

  await assert.rejects(
    service.upload("creator-1", "event-1", Uint8Array.of(1, 2, 3), "image/png"),
    { code: "WATCH_CULTURAL_POSTER_INVALID" },
  );
  await assert.rejects(service.upload("creator-1", "event-1", Uint8Array.of(1), "text/plain"), {
    code: "WATCH_CULTURAL_POSTER_TYPE_INVALID",
  });
  assert.equal(prepared.length, 0);
  assert.equal(objects.size, 0);
});

test("Watch cultural poster content requires the exact current media identity", async () => {
  const { service } = fixture();
  const { mediaId } = await service.upload("creator-1", "event-1", await posterPng(), "image/png");

  await assert.rejects(service.content("event-1", "different-media"), {
    code: "WATCH_CULTURAL_POSTER_NOT_FOUND",
  });
  await assert.rejects(service.content("event-2", mediaId), {
    code: "WATCH_CULTURAL_POSTER_NOT_FOUND",
  });
});

test("Watch cultural poster delete delegates authorization and clears only its owner", async () => {
  const { service, authorization, current } = fixture();
  await service.upload("creator-1", "event-1", await posterPng(), "image/png");

  await service.delete("creator-1", "event-1");

  assert.equal(current(), null);
  assert.deepEqual(authorization, ["manage:creator-1:event-1", "manage:creator-1:event-1"]);
  await assert.rejects(service.delete("creator-1", "event-1"), {
    code: "WATCH_CULTURAL_POSTER_NOT_FOUND",
  });
});

test("Watch cultural poster cleanup validates the exact key and protects current references", async () => {
  const { createWatchCulturalPosterCleanupHandler } =
    await import("../apps/worker/src/events/watch-cultural-poster-cleanup.js");
  const mediaId = "3a999be2-e8be-4a9d-bc61-4f526fbd4a13";
  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "WATCH_MEDIA",
    ownerId: "event-1",
    mediaId,
    variant: "master",
  });
  let referenced = true;
  const removed: string[] = [];
  const handler = createWatchCulturalPosterCleanupHandler(
    {
      watchCulturalEventDetails: {
        findFirst: async () => (referenced ? { eventId: "event-1" } : null),
      },
    } as never,
    {
      remove: async (objectKey) => {
        removed.push(objectKey);
      },
    },
    "staging",
  );
  const event = {
    id: mediaId,
    topic: "event.watch-cultural-poster.reconcile",
    payload: { eventId: "event-1", mediaId, objectKey: key },
  };

  await handler(event);
  assert.deepEqual(removed, []);
  await assert.rejects(handler({ ...event, payload: { ...event.payload, objectKey: "foreign" } }));
  assert.deepEqual(removed, []);
  referenced = false;
  await handler(event);
  assert.deepEqual(removed, [key]);
});
