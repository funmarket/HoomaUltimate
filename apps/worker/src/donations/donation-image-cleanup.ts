import {
  DONATION_IMAGE_CLEANUP_TOPIC,
  donationImageCleanupPayloadSchema,
} from "@hooma/contracts/donations";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createDonationImageCleanupHandler(
  database: PrismaClient,
  storage: ObjectStorage,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    if (event.topic !== DONATION_IMAGE_CLEANUP_TOPIC)
      throw new Error("Unexpected Donation image cleanup topic");
    const payload = donationImageCleanupPayloadSchema.parse(event.payload);
    const expected = buildMediaObjectKey({
      scope,
      namespace: "DONATION_PHOTO",
      ownerId: payload.donationOfferId,
      mediaId: payload.imageId,
      variant: "master",
    });
    if (payload.objectKey !== expected)
      throw new Error("Donation cleanup key is outside the Donations ownership boundary");
    const referenced = await database.donationImage.findFirst({
      where: { objectKey: payload.objectKey },
      select: { id: true },
    });
    if (!referenced) await storage.remove(payload.objectKey);
  };
}
