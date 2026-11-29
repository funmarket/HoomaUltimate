import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { WatchMatchLogoService } from "../apps/api/src/modules/events/application/watch-match-logo.service.js";
import type {
  WatchMatchLogoDescriptor,
  WatchMatchLogoRepository,
} from "../apps/api/src/modules/events/application/watch-match-logo.repository.js";

test("Match logo upload uses one exact scoped master and independently adopts the selected side", async () => {
  let current: WatchMatchLogoDescriptor | null = null;
  const prepared: WatchMatchLogoDescriptor[] = [];
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const repository: WatchMatchLogoRepository = {
    prepare: async (row) => {
      prepared.push(row);
    },
    adopt: async (row) => {
      current = row;
    },
    current: async (eventId, slot, mediaId) =>
      current?.eventId === eventId && current.slot === slot && current.mediaId === mediaId
        ? current
        : null,
    remove: async (eventId, slot) => {
      if (current?.eventId !== eventId || current.slot !== slot) return false;
      current = null;
      return true;
    },
  };
  const storage: ObjectStorage = {
    put: async (key, body, contentType) => {
      assert.equal(prepared.length, 1);
      objects.set(key, { body, contentType });
      return { key, contentType, sizeBytes: body.byteLength };
    },
    get: async (key) => {
      const value = objects.get(key);
      if (!value) throw new Error("missing");
      return { key, ...value, sizeBytes: value.body.byteLength };
    },
    remove: async (key) => {
      objects.delete(key);
    },
  };
  const auth: string[] = [];
  const service = new WatchMatchLogoService(
    {
      requireMatchManage: async (userId, eventId) => {
        auth.push(`manage:${userId}:${eventId}`);
      },
      requirePublicMatch: async (eventId) => {
        auth.push(`public:${eventId}`);
      },
    },
    repository,
    storage,
    "staging",
  );
  const png = new Uint8Array(
    await sharp({ create: { width: 64, height: 64, channels: 3, background: "#213a75" } })
      .png()
      .toBuffer(),
  );
  const uploaded = await service.upload("creator", "event", "teamTwo", png, "image/png");
  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "WATCH_MEDIA",
    ownerId: "event",
    mediaId: uploaded.mediaId,
    variant: "master",
  });
  assert.equal(prepared[0]?.objectKey, key);
  assert.equal(prepared[0]?.slot, "teamTwo");
  assert.equal(
    uploaded.imageUrl,
    `/api/public/v1/events/event/match-logo/teamTwo/${uploaded.mediaId}`,
  );
  assert.equal(objects.size, 1);
  assert.equal(
    (await sharp(await service.content("event", "teamTwo", uploaded.mediaId)).metadata()).format,
    "webp",
  );
  assert.deepEqual(auth, ["manage:creator:event", "public:event"]);
});

test("Match logo rejects corrupt bytes before preparing storage", async () => {
  const prepared: WatchMatchLogoDescriptor[] = [];
  const repo: WatchMatchLogoRepository = {
    prepare: async (row) => {
      prepared.push(row);
    },
    adopt: async () => {},
    current: async () => null,
    remove: async () => false,
  };
  const storage: ObjectStorage = {
    put: async (key, body, contentType) => ({ key, contentType, sizeBytes: body.byteLength }),
    get: async () => {
      throw new Error("unused");
    },
    remove: async () => {},
  };
  const service = new WatchMatchLogoService(
    { requireMatchManage: async () => {}, requirePublicMatch: async () => {} },
    repo,
    storage,
    "staging",
  );
  await assert.rejects(
    service.upload("creator", "event", "teamOne", new Uint8Array([1, 2]), "image/png"),
  );
  assert.equal(prepared.length, 0);
});
