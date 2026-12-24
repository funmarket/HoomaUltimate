import {
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  rideDriverProfilePhotoCleanupPayloadSchema,
} from "@hooma/contracts/rides";
import type { PrismaClient } from "@hooma/database";
import { buildMediaObjectKey, type MediaStorageScope } from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export function createRideDriverProfilePhotoCleanupHandler(
  database: PrismaClient,
  storage: Pick<ObjectStorage, "remove">,
  scope: MediaStorageScope,
): OutboxHandler {
  return async (event) => {
    const payload = rideDriverProfilePhotoCleanupPayloadSchema.parse(event.payload);
    if (
      event.topic !== RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC ||
      !SAFE_ID.test(payload.userId) ||
      !SAFE_ID.test(payload.mediaId) ||
      payload.userId.includes("..")
    ) {
      throw new Error("Ride driver profile photo cleanup identity is invalid");
    }
    const exactKey = buildMediaObjectKey({
      scope,
      namespace: "RIDE_VEHICLE",
      ownerId: payload.userId,
      mediaId: payload.mediaId,
      variant: "master",
    });
    if (payload.objectKey !== exactKey) {
      throw new Error("Ride driver profile photo key is outside its ownership boundary");
    }
    const reference = await database.rideDriverProfile.findFirst({
      where: { OR: [{ photoMediaId: payload.mediaId }, { photoObjectKey: exactKey }] },
      select: { userId: true },
    });
    if (reference) return;
    const privateReference = await database.rideDriverRegistrationPhoto.findFirst({
      where: { OR: [{ mediaId: payload.mediaId }, { objectKey: exactKey }] },
      select: { userId: true },
    });
    const displayReference = await database.rideDriverDisplayPhoto.findFirst({
      where: { OR: [{ mediaId: payload.mediaId }, { objectKey: exactKey }] },
      select: { userId: true },
    });
    if (!privateReference && !displayReference) {
      for (const variant of payload.variants ?? ["master"]) {
        await storage.remove(
          buildMediaObjectKey({
            scope,
            namespace: "RIDE_VEHICLE",
            ownerId: payload.userId,
            mediaId: payload.mediaId,
            variant,
          }),
        );
      }
    }
  };
}
