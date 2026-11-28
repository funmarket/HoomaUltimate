import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { profileUpdateSchema } from "@hooma/contracts/profile";
import { AvatarService } from "../apps/api/src/modules/identity/application/avatar.service.js";
import type {
  AvatarDescriptor,
  AvatarRepository,
} from "../apps/api/src/modules/identity/application/avatar.repository.js";

function fixture() {
  let current: AvatarDescriptor | null = null;
  const prepared: AvatarDescriptor[] = [];
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const repository: AvatarRepository = {
    prepare: async (input) => {
      prepared.push(input);
    },
    adopt: async (input) => {
      current = input;
    },
    current: async (userId, mediaId) =>
      current?.userId === userId && current.mediaId === mediaId ? current : null,
  };
  const storage: ObjectStorage = {
    put: async (key, body, contentType) => {
      assert.equal(prepared.length, 1, "reconciliation intent must precede storage PUT");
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
  return { service: new AvatarService(repository, storage, "staging"), prepared, objects };
}

test("Identity avatar upload prepares reconciliation before storing one scoped WebP master", async () => {
  const { service, prepared, objects } = fixture();
  const input = new Uint8Array(
    await sharp({
      create: {
        width: 64,
        height: 40,
        channels: 3,
        background: "#123456",
      },
    })
      .png()
      .toBuffer(),
  );
  const { mediaId } = await service.upload("user-1", input, "image/png");
  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "PROFILE_AVATAR",
    ownerId: "user-1",
    mediaId,
    variant: "master",
  });
  assert.equal(prepared[0]?.objectKey, key);
  assert.equal(objects.size, 1);
  assert.equal((await sharp(await service.content("user-1", mediaId)).metadata()).format, "webp");
  await assert.rejects(service.content("user-2", mediaId), { code: "AVATAR_NOT_FOUND" });
});

test("profile updates accept existing external URLs and the current managed avatar path", () => {
  for (const photoUrl of [
    "https://example.com/avatar.png",
    "/api/public/v1/profiles/avatar/user-1/3a999be2-e8be-4a9d-bc61-4f526fbd4a13",
  ]) {
    assert.equal(
      profileUpdateSchema.safeParse({
        username: "member_1",
        displayName: "Member One",
        photoUrl,
        bio: null,
        identities: [],
        player: null,
      }).success,
      true,
    );
  }
});

test("Identity avatar rejects invalid bytes before creating an upload intent", async () => {
  const { service, prepared, objects } = fixture();
  await assert.rejects(service.upload("user-1", Uint8Array.of(1, 2, 3), "image/png"), {
    code: "AVATAR_IMAGE_INVALID",
  });
  await assert.rejects(service.upload("user-1", Uint8Array.of(1), "text/plain"), {
    code: "AVATAR_TYPE_INVALID",
  });
  assert.equal(prepared.length, 0);
  assert.equal(objects.size, 0);
});

test("avatar cleanup rejects a foreign key and protects the current reference", async () => {
  const { createAvatarCleanupHandler } =
    await import("../apps/worker/src/identity/avatar-cleanup.js");
  const mediaId = "3a999be2-e8be-4a9d-bc61-4f526fbd4a13";
  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "PROFILE_AVATAR",
    ownerId: "user-1",
    mediaId,
    variant: "master",
  });
  const removed: string[] = [];
  let referenced = true;
  const database = {
    userPresentation: {
      findFirst: async () => (referenced ? { userId: "user-1" } : null),
    },
  };
  const handler = createAvatarCleanupHandler(
    database as never,
    {
      remove: async (objectKey) => {
        removed.push(objectKey);
      },
    },
    "staging",
  );
  const event = {
    id: mediaId,
    topic: "profile.avatar.reconcile",
    payload: { userId: "user-1", mediaId, objectKey: key },
  };
  await handler(event);
  assert.deepEqual(removed, []);
  await assert.rejects(handler({ ...event, payload: { ...event.payload, objectKey: "other" } }));
  assert.deepEqual(removed, []);
  referenced = false;
  await handler(event);
  assert.deepEqual(removed, [key]);
});
