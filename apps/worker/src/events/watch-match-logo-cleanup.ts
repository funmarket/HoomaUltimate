import {
  WATCH_MATCH_LOGO_RECONCILE_TOPIC,
  watchMatchLogoCleanupPayloadSchema,
} from "@hooma/contracts/events";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { PrismaClient } from "@hooma/database";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createWatchMatchLogoCleanupHandler(
  db: PrismaClient,
  storage: Pick<ObjectStorage, "remove">,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    if (event.topic !== WATCH_MATCH_LOGO_RECONCILE_TOPIC)
      throw new Error("Invalid Match logo cleanup identity");
    const input = watchMatchLogoCleanupPayloadSchema.parse(event.payload);
    if (
      input.mediaId !== event.id ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(input.mediaId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(input.eventId) ||
      input.eventId.includes("..")
    )
      throw new Error("Invalid Match logo cleanup identity");
    const expected = buildMediaObjectKey({
      scope,
      namespace: "WATCH_MEDIA",
      ownerId: input.eventId,
      mediaId: input.mediaId,
      variant: "master",
    });
    if (input.objectKey !== expected) throw new Error("Invalid Match logo cleanup key");
    const current = await db.watchEventDetails.findFirst({
      where: {
        OR: [{ teamOneLogoObjectKey: input.objectKey }, { teamTwoLogoObjectKey: input.objectKey }],
      },
      select: { eventId: true },
    });
    if (current) return;
    await storage.remove(input.objectKey);
  };
}
