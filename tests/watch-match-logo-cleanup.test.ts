import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { WATCH_MATCH_LOGO_RECONCILE_TOPIC } from "@hooma/contracts/events";
import { createWatchMatchLogoCleanupHandler } from "../apps/worker/src/events/watch-match-logo-cleanup.js";

test("Match logo cleanup removes only exact unreferenced scoped master keys", async () => {
  const key = buildMediaObjectKey({
    scope: "staging",
    namespace: "WATCH_MEDIA",
    ownerId: "event-1",
    mediaId: "media-1",
    variant: "master",
  });
  const removed: string[] = [];
  let referenced: string | null = null;
  const db = {
    watchEventDetails: { findFirst: async () => (referenced ? { eventId: "event-1" } : null) },
  } as unknown as PrismaClient;
  const storage = {
    remove: async (value: string) => {
      removed.push(value);
    },
  } as Pick<ObjectStorage, "remove">;
  const handler = createWatchMatchLogoCleanupHandler(db, storage, "staging");
  const event = {
    id: "media-1",
    topic: WATCH_MATCH_LOGO_RECONCILE_TOPIC,
    payload: { eventId: "event-1", slot: "teamOne", mediaId: "media-1", objectKey: key },
  };
  await handler(event);
  assert.deepEqual(removed, [key]);
  referenced = key;
  await handler(event);
  assert.deepEqual(removed, [key]);
  await assert.rejects(
    handler({ ...event, payload: { ...event.payload, objectKey: "foreign/key" } }),
  );
});
