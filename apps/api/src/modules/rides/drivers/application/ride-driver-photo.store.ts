import { randomUUID } from "node:crypto";
import {
  buildMediaObjectKey,
  MediaProcessingError,
  MediaVariantWriteError,
  PHOTO_STANDARD,
  processMedia,
  writeMediaVariants,
  type MediaInputContentType,
  type MediaStorageScope,
} from "@hooma/media-processing";
import type { RideDriverDisplaySlot, RideDriverRegistrationSlot } from "@hooma/contracts/rides";
import type { ObjectStorage, StoredObject } from "@hooma/storage";
import { RideError } from "../../shared/domain/ride-error.js";
import type {
  RideDriverProfileRecord,
  RideDriverProfileRepository,
} from "./ride-driver-profile.repository.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface RideDriverPhotoUpload {
  readonly contentType: string;
  readonly body: Uint8Array;
}

/** A driver's vehicle photos: checking, storing and reading the files. Who may do so is the services' call. */
export class RideDriverPhotoStore {
  constructor(
    private readonly repository: Pick<
      RideDriverProfileRepository,
      "preparePhotoUpload" | "adoptPhotoUpload"
    >,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
  ) {}

  /** Stores the driver's own photo: their vehicle's, or one registration slot's. */
  async saveOriginal(
    userId: string,
    input: RideDriverPhotoUpload,
    slot?: RideDriverRegistrationSlot,
  ): Promise<RideDriverProfileRecord> {
    const { storage, scope, processed } = await this.process(input, "photo", ["master"]);
    const variant = processed.variants[0];
    if (
      processed.variants.length !== 1 ||
      variant?.variant !== "master" ||
      variant.contentType !== "image/webp"
    ) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
        "Photo could not be processed",
      );
    }

    const mediaId = randomUUID();
    const identity = {
      scope,
      namespace: "RIDE_VEHICLE" as const,
      ownerId: userId,
      mediaId,
    };
    const objectKey = buildMediaObjectKey({ ...identity, variant: "master" });
    await this.repository.preparePhotoUpload(userId, mediaId, objectKey, slot);
    let uploadedKey: string | null = null;
    try {
      const written = await writeMediaVariants({ storage, identity, processed });
      const stored = written.descriptors[0];
      if (
        written.descriptors.length !== 1 ||
        !stored ||
        stored.objectKey !== objectKey ||
        stored.contentType !== "image/webp"
      ) {
        throw new Error("Unexpected Ride driver profile media descriptor");
      }
      uploadedKey = stored.objectKey;
      const current = await this.repository.adoptPhotoUpload({
        userId,
        mediaId,
        objectKey,
        sizeBytes: stored.sizeBytes,
        ...(slot ? { slot } : {}),
      });
      if (!current)
        throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Vehicle profile was removed");
      uploadedKey = null;
      return current;
    } catch (error) {
      if (uploadedKey) await removeQuietly(storage, uploadedKey);
      if (error instanceof RideError) throw error;
      if (error instanceof MediaVariantWriteError) {
        throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED", "Photo upload failed");
      }
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED", "Photo could not be saved");
    }
  }

  /** Stores the copy an App Admin approved for other members to see. */
  async saveDisplay(
    adminUserId: string,
    userId: string,
    slot: RideDriverDisplaySlot,
    reviewRevision: string,
    input: RideDriverPhotoUpload,
  ): Promise<void> {
    const { storage, scope, processed } = await this.process(input, "display photo", [
      "master",
      "card",
      "thumb",
    ]);
    const mediaId = randomUUID();
    const identity = {
      scope,
      namespace: "RIDE_VEHICLE" as const,
      ownerId: userId,
      mediaId,
    };
    const variants = ["master", "card", "thumb"] as const;
    const masterKey = buildMediaObjectKey({ ...identity, variant: "master" });
    await this.repository.preparePhotoUpload(userId, mediaId, masterKey, slot, "DISPLAY", variants);
    let uploadedKeys: string[] = [];
    try {
      const written = await writeMediaVariants({ storage, identity, processed });
      uploadedKeys = written.descriptors.map((descriptor) => descriptor.objectKey);
      const byVariant = new Map(
        written.descriptors.map((descriptor) => [descriptor.variant, descriptor]),
      );
      const master = byVariant.get("master");
      if (
        written.descriptors.length !== variants.length ||
        variants.some(
          (variant) =>
            byVariant.get(variant)?.objectKey !== buildMediaObjectKey({ ...identity, variant }),
        ) ||
        !master ||
        master.contentType !== "image/webp"
      ) {
        throw new Error("Unexpected Driver Card display media descriptors");
      }
      const adopted = await this.repository.adoptPhotoUpload({
        userId,
        mediaId,
        objectKey: masterKey,
        sizeBytes: master.sizeBytes,
        slot,
        assetKind: "DISPLAY",
        approvedByUserId: adminUserId,
        displayReviewRevision: reviewRevision,
        variants,
      });
      if (!adopted)
        throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Driver profile was removed");
      uploadedKeys = [];
    } catch (error) {
      for (const key of uploadedKeys) await removeQuietly(storage, key);
      if (error instanceof RideError) throw error;
      if (error instanceof MediaVariantWriteError) {
        throw new RideError(
          "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
          "Display photo upload failed",
        );
      }
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
        "Display photo could not be saved",
      );
    }
  }

  async readOriginal(
    profile: Pick<RideDriverProfileRecord, "userId" | "photo">,
  ): Promise<StoredObject> {
    if (!this.storage || !this.scope || !profile.photo) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }
    const expectedKey = buildMediaObjectKey({
      scope: this.scope,
      namespace: "RIDE_VEHICLE",
      ownerId: profile.userId,
      mediaId: profile.photo.mediaId,
      variant: "master",
    });
    if (profile.photo.objectKey !== expectedKey) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    }
    try {
      const stored = await this.storage.get(expectedKey);
      if (
        stored.key !== expectedKey ||
        stored.contentType !== "image/webp" ||
        stored.sizeBytes !== profile.photo.sizeBytes ||
        stored.body.byteLength !== profile.photo.sizeBytes
      )
        throw new Error("Stored Ride vehicle media descriptor differs");
      return stored;
    } catch {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UNAVAILABLE", "Vehicle photo is unavailable");
    }
  }

  async readDisplay(
    userId: string,
    photo: { readonly mediaId: string; readonly sizeBytes: number },
    variant: "card" | "thumb",
  ): Promise<StoredObject> {
    if (!this.storage || !this.scope) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }
    const expectedKey = buildMediaObjectKey({
      scope: this.scope,
      namespace: "RIDE_VEHICLE",
      ownerId: userId,
      mediaId: photo.mediaId,
      variant,
    });
    try {
      const stored = await this.storage.get(expectedKey);
      if (
        stored.key !== expectedKey ||
        stored.contentType !== "image/webp" ||
        stored.body.byteLength !== stored.sizeBytes ||
        (variant === "card" && stored.sizeBytes > photo.sizeBytes)
      ) {
        throw new Error("Stored Ride Driver Card display descriptor differs");
      }
      return stored;
    } catch {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UNAVAILABLE", "Display photo is unavailable");
    }
  }

  private async process(
    input: RideDriverPhotoUpload,
    noun: "photo" | "display photo",
    requestedVariants: ("master" | "card" | "thumb")[],
  ) {
    const contentType = input.contentType.trim().toLowerCase().split(";")[0] ?? "";
    if (!PHOTO_TYPES.has(contentType)) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
        `Choose a JPEG, PNG, or WebP ${noun}`,
      );
    }
    if (!input.body.byteLength || input.body.byteLength > MAX_PHOTO_BYTES) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_TOO_LARGE", "Photo must be 5 MiB or smaller");
    }
    if (!this.storage || !this.scope) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }
    try {
      const processed = await processMedia({
        body: input.body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        requestedVariants,
        maxInputBytes: MAX_PHOTO_BYTES,
      });
      return { storage: this.storage, scope: this.scope, processed };
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new RideError(
          "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
          `Choose a valid JPEG, PNG, or WebP ${noun}`,
        );
      }
      throw error;
    }
  }
}

async function removeQuietly(storage: ObjectStorage, key: string): Promise<void> {
  try {
    await storage.remove(key);
  } catch {
    // The durable pre-write reconciliation intent remains pending.
  }
}
