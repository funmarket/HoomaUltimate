import {
  WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
  watchCulturalPosterCleanupPayloadSchema,
} from "@hooma/contracts/events";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export function createWatchCulturalPosterCleanupHandler(
  database: PrismaClient,
  storage: Pick<ObjectStorage, "remove">,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    const payload = watchCulturalPosterCleanupPayloadSchema.parse(event.payload);
    if (
      event.topic !== WATCH_CULTURAL_POSTER_RECONCILE_TOPIC ||
      event.id !== payload.mediaId ||
      !SAFE_ID.test(payload.eventId) ||
      !SAFE_ID.test(payload.mediaId) ||
      payload.eventId.includes("..") ||
      payload.mediaId.includes("..")
    ) {
      throw new Error("Watch cultural poster cleanup identity is invalid");
    }
    const exactKey = buildMediaObjectKey({
      scope,
      namespace: "WATCH_MEDIA",
      ownerId: payload.eventId,
      mediaId: payload.mediaId,
      variant: "master",
    });
    if (payload.objectKey !== exactKey) {
      throw new Error("Watch cultural poster cleanup key is invalid");
    }
    const reference = await database.watchCulturalEventDetails.findFirst({
      where: {
        OR: [{ posterMediaId: payload.mediaId }, { posterObjectKey: exactKey }],
      },
      select: { eventId: true },
    });
    if (!reference) await storage.remove(exactKey);
  };
}
