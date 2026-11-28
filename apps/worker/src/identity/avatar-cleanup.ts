import {
  PROFILE_AVATAR_RECONCILE_TOPIC,
  profileAvatarCleanupPayloadSchema,
} from "@hooma/contracts/profile";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export function createAvatarCleanupHandler(
  database: PrismaClient,
  storage: Pick<ObjectStorage, "remove">,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    const payload = profileAvatarCleanupPayloadSchema.parse(event.payload);
    if (
      event.topic !== PROFILE_AVATAR_RECONCILE_TOPIC ||
      event.id !== payload.mediaId ||
      !SAFE_ID.test(payload.userId) ||
      !SAFE_ID.test(payload.mediaId) ||
      payload.userId.includes("..") ||
      payload.mediaId.includes("..")
    ) {
      throw new Error("Avatar cleanup identity is invalid");
    }
    const exactKey = buildMediaObjectKey({
      scope,
      namespace: "PROFILE_AVATAR",
      ownerId: payload.userId,
      mediaId: payload.mediaId,
      variant: "master",
    });
    if (payload.objectKey !== exactKey) throw new Error("Avatar cleanup key is invalid");
    const reference = await database.userPresentation.findFirst({
      where: { OR: [{ avatarMediaId: payload.mediaId }, { avatarObjectKey: exactKey }] },
      select: { userId: true },
    });
    if (!reference) await storage.remove(exactKey);
  };
}
