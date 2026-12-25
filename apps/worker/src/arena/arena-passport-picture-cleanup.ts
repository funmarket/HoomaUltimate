import {
  ARENA_PASSPORT_PICTURE_TOPIC,
  arenaPassportPicturePayloadSchema,
} from "@hooma/contracts/arena-passport";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Removes a Passport picture nothing points at any more. */
export function createArenaPassportPictureCleanupHandler(
  database: PrismaClient,
  storage: Pick<ObjectStorage, "remove">,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    const { userId, mediaId, variant } = arenaPassportPicturePayloadSchema.parse(event.payload);
    if (event.topic !== ARENA_PASSPORT_PICTURE_TOPIC || event.id !== mediaId)
      throw new Error("Arena picture cleanup identity is invalid");
    const used =
      (await database.arenaAthletePassport.count({ where: { photoMediaId: mediaId } })) +
      (await database.arenaPassportHighlight.count({ where: { coverMediaId: mediaId } }));
    if (used) return;
    await storage.remove(
      buildMediaObjectKey({
        scope,
        namespace: "ARENA_PASSPORT",
        ownerId: userId,
        mediaId,
        variant,
      }),
    );
  };
}
