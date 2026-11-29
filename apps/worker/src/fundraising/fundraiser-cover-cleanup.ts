import {
  FUNDRAISER_COVER_RECONCILE_TOPIC,
  fundraiserCoverCleanupPayloadSchema,
} from "@hooma/contracts/fundraising";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createFundraiserCoverCleanupHandler(
  database: PrismaClient,
  storage: ObjectStorage,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    if (event.topic !== FUNDRAISER_COVER_RECONCILE_TOPIC) {
      throw new Error("Unexpected Fundraising cover cleanup topic");
    }
    const payload = fundraiserCoverCleanupPayloadSchema.parse(event.payload);
    const expected = buildMediaObjectKey({
      scope,
      namespace: "FUNDRAISER_COVER",
      ownerId: payload.fundraiserId,
      mediaId: payload.mediaId,
      variant: "master",
    });
    if (payload.objectKey !== expected) {
      throw new Error("Fundraiser cleanup key is outside the Fundraising ownership boundary");
    }
    const referenced = await database.fundraiserMedia.findFirst({
      where: {
        fundraiserId: payload.fundraiserId,
        id: payload.mediaId,
        objectKey: payload.objectKey,
      },
      select: { id: true },
    });
    if (!referenced) await storage.remove(payload.objectKey);
  };
}
