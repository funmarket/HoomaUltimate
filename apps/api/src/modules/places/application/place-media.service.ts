import { randomUUID } from "node:crypto";
import {
  PLACE_APP_ADMIN_IMAGE_LIMIT,
  PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT,
  PLACE_IMAGE_CONTENT_TYPES,
  PLACE_IMAGE_MAX_BYTES,
  PLACE_OWNER_IMAGE_LIMIT,
  placeExternalImageInputSchema,
  placeImageOrderSchema,
  placeManagedImagePath as managedImagePath,
  placeImageObjectKey as objectKey,
  type PlaceExternalImageInput,
  type PlaceImageContentType,
  type PlaceImageOrderInput,
} from "@hooma/contracts/places";
import {
  PHOTO_STANDARD,
  planMediaObjectKeys,
  writeMediaVariants,
  type MediaStorageScope,
} from "@hooma/media-processing";
import type { ObjectStorage, ObjectStorageReadUrlSigner } from "@hooma/storage";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import { PlaceMediaError } from "../domain/place-media-error.js";
import type { ExternalPlaceImageResolver } from "./external-place-image-resolver.js";
import type { PlaceImageProcessor } from "./place-image-processor.js";
import type { PlaceRepository } from "./place.repository.js";

const PLACE_IMAGE_READ_URL_TTL_SECONDS = 5 * 60;
const PLACE_IMAGE_TYPES = new Set<string>(PLACE_IMAGE_CONTENT_TYPES);

export interface PlaceImageUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
}

function normalizeContentType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function supportsReadUrlSigning(
  storage: ObjectStorage,
): storage is ObjectStorage & ObjectStorageReadUrlSigner {
  return "createReadUrl" in storage && typeof storage.createReadUrl === "function";
}

export class PlaceMediaService {
  constructor(
    private readonly places: PlaceRepository,
    private readonly platformAdmin: PlatformAdminAccessPort,
    private readonly externalResolver: ExternalPlaceImageResolver,
    private readonly storage: ObjectStorage | null,
    private readonly processor: PlaceImageProcessor,
    private readonly mediaStorageScope: MediaStorageScope | null,
  ) {}

  async addExternal(userId: string, placeId: string, input: PlaceExternalImageInput) {
    const maxImages = await this.requireMediaAccess(userId, placeId);
    const parsed = placeExternalImageInputSchema.parse(input);
    const imageUrl = await this.externalResolver.resolve(parsed.url);
    return this.addImage(placeId, randomUUID(), imageUrl, maxImages);
  }

  async replaceExternal(
    userId: string,
    placeId: string,
    previousImageId: string,
    input: PlaceExternalImageInput,
  ) {
    await this.requireMediaAccess(userId, placeId);
    const parsed = placeExternalImageInputSchema.parse(input);
    const imageUrl = await this.externalResolver.resolve(parsed.url);
    return this.replaceImage(placeId, previousImageId, randomUUID(), imageUrl, null, false);
  }

  async addUpload(userId: string, placeId: string, input: PlaceImageUploadInput) {
    return this.saveUpload(userId, placeId, input);
  }

  async replaceUpload(
    userId: string,
    placeId: string,
    previousImageId: string,
    input: PlaceImageUploadInput,
  ) {
    return this.saveUpload(userId, placeId, input, previousImageId);
  }

  private async saveUpload(
    userId: string,
    placeId: string,
    input: PlaceImageUploadInput,
    previousImageId?: string,
  ) {
    const access =
      previousImageId === undefined
        ? await this.submissionMediaAccess(userId, placeId)
        : {
            maxImages: await this.requireMediaAccess(userId, placeId),
            pendingPitchContributorId: undefined,
          };
    const { maxImages, pendingPitchContributorId } = access;
    const contentType = normalizeContentType(input.contentType);
    if (!PLACE_IMAGE_TYPES.has(contentType)) {
      throw new PlaceMediaError(
        "PLACE_IMAGE_TYPE_INVALID",
        "Place photo must be JPEG, PNG, or WebP",
      );
    }
    if (!input.body.byteLength) {
      throw new PlaceMediaError("PLACE_IMAGE_REQUIRED", "Place photo bytes are required");
    }
    if (input.body.byteLength > PLACE_IMAGE_MAX_BYTES) {
      throw new PlaceMediaError("PLACE_IMAGE_TOO_LARGE", "Place photo must be 5 MiB or smaller");
    }
    if (!this.storage || !this.mediaStorageScope) {
      throw new PlaceMediaError(
        "PLACE_IMAGE_STORAGE_NOT_CONFIGURED",
        "Place photo storage is not configured",
      );
    }

    const processed = await this.processor.process(
      input.body,
      contentType as PlaceImageContentType,
    );
    if (
      processed.profile !== PHOTO_STANDARD.id ||
      processed.selectedVariants?.length !== 1 ||
      processed.selectedVariants[0] !== "master" ||
      processed.variants.length !== 1 ||
      processed.variants[0]?.variant !== "master"
    ) {
      throw new PlaceMediaError("PLACE_IMAGE_TYPE_INVALID", "Place photo processing failed");
    }

    const imageId = randomUUID();
    const identity = {
      scope: this.mediaStorageScope,
      namespace: "PLACE_PHOTO" as const,
      ownerId: placeId,
      mediaId: imageId,
    };
    const [plannedObject] = planMediaObjectKeys({
      ...identity,
      profile: PHOTO_STANDARD,
      requestedVariants: ["master"],
    });
    if (!plannedObject) {
      throw new PlaceMediaError("PLACE_IMAGE_TYPE_INVALID", "Place photo processing failed");
    }
    const key = plannedObject.objectKey;
    await this.places.prepareImageUpload(placeId, imageId, key);
    try {
      const written = await writeMediaVariants({ storage: this.storage, identity, processed });
      const master = written.descriptors.find(({ variant }) => variant === "master");
      if (!master || master.objectKey !== key || written.descriptors.length !== 1) {
        throw new PlaceMediaError("PLACE_IMAGE_TYPE_INVALID", "Place photo processing failed");
      }
      try {
        return previousImageId === undefined
          ? await this.places.addPreparedImage(
              placeId,
              imageId,
              master.objectKey,
              maxImages,
              pendingPitchContributorId,
            )
          : await this.replaceImage(
              placeId,
              previousImageId,
              imageId,
              managedImagePath(placeId, imageId),
              master.objectKey,
              true,
            );
      } catch (error) {
        if (error instanceof Error && error.message === "PLACE_IMAGE_LIMIT_REACHED") {
          throw new PlaceMediaError(
            "PLACE_IMAGE_LIMIT_REACHED",
            `This gallery is already at its ${maxImages}-photo limit`,
          );
        }
        if (error instanceof Error && error.message === "PLACE_IMAGE_UPLOAD_EXPIRED") {
          throw new Error("Place photo upload expired; please retry");
        }
        throw error;
      }
    } catch (error) {
      try {
        // A commit response can fail after publication; never remove a published image.
        const published = await this.places.getImage(placeId, imageId);
        if (published?.objectKey !== key) await this.storage.remove(key);
      } catch {
        // The pre-upload intent remains durable when immediate cleanup cannot complete.
      }
      throw error;
    }
  }

  private async replaceImage(
    placeId: string,
    previousImageId: string,
    nextImageId: string,
    nextImageUrl: string,
    nextObjectKey: string | null,
    prepared: boolean,
  ) {
    try {
      return await this.places.replaceImage(
        placeId,
        previousImageId,
        nextImageId,
        nextImageUrl,
        nextObjectKey,
        prepared,
      );
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_IMAGE_STALE") {
        throw new PlaceMediaError(
          "PLACE_IMAGE_STALE",
          "Selected Place photo has changed. Refresh the gallery and try again",
        );
      }
      throw error;
    }
  }

  async delete(userId: string, placeId: string, imageId: string) {
    await this.requireMediaAccess(userId, placeId);
    const deleted = await this.places.deleteImage(placeId, imageId);
    if (!deleted) throw new PlaceMediaError("PLACE_IMAGE_NOT_FOUND", "Place photo not found");
    return { ok: true as const };
  }

  async reorder(userId: string, placeId: string, input: PlaceImageOrderInput) {
    const { pendingPitchContributorId } = await this.submissionMediaAccess(userId, placeId);
    const parsed = placeImageOrderSchema.parse(input);
    try {
      return await this.places.reorderImages(placeId, parsed.imageIds, pendingPitchContributorId);
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_IMAGE_ORDER_INVALID") {
        throw new PlaceMediaError(
          "PLACE_IMAGE_ORDER_INVALID",
          "Photo order must contain every photo once",
        );
      }
      throw error;
    }
  }

  async deliveryUrlPublic(placeId: string, imageId: string): Promise<string> {
    if (!(await this.places.getApproved(placeId))) {
      throw new PlaceMediaError("PLACE_NOT_FOUND", "Approved Place not found");
    }
    const image = await this.places.getImage(placeId, imageId);
    if (!image || image.imageUrl !== managedImagePath(placeId, imageId)) {
      throw new PlaceMediaError("PLACE_IMAGE_NOT_FOUND", "Place photo not found");
    }
    if (!this.storage || !supportsReadUrlSigning(this.storage)) {
      throw new PlaceMediaError(
        "PLACE_IMAGE_STORAGE_NOT_CONFIGURED",
        "Place photo storage is not configured",
      );
    }
    return this.storage.createReadUrl(
      image.objectKey ?? objectKey(placeId, imageId),
      PLACE_IMAGE_READ_URL_TTL_SECONDS,
    );
  }

  async managementImageLimit(userId: string, placeId: string): Promise<number | null> {
    if (await this.platformAdmin.isPlatformAdmin(userId)) return PLACE_APP_ADMIN_IMAGE_LIMIT;
    if (await this.places.canManageOwnerMedia(placeId, userId)) return PLACE_OWNER_IMAGE_LIMIT;
    return null;
  }

  // Original Fan Pitch submitters may finish the pending submission's upload and ordering,
  // not replace/delete media or manage the venue. Rechecked under the gallery write lock.
  private async submissionMediaAccess(userId: string, placeId: string) {
    const limit = await this.managementImageLimit(userId, placeId);
    if (limit !== null) return { maxImages: limit, pendingPitchContributorId: undefined };
    if (await this.places.canContributePendingPitchMedia(placeId, userId)) {
      return {
        maxImages: PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT,
        pendingPitchContributorId: userId,
      };
    }
    throw new PlaceMediaError(
      "PLACE_IMAGE_MANAGE_FORBIDDEN",
      "Verified owner, pending Pitch contributor, or App Admin access required",
    );
  }

  private async requireMediaAccess(userId: string, placeId: string): Promise<number> {
    const limit = await this.managementImageLimit(userId, placeId);
    if (limit !== null) return limit;
    throw new PlaceMediaError(
      "PLACE_IMAGE_MANAGE_FORBIDDEN",
      "Verified owner, pending owner submitter, or App Admin access required",
    );
  }

  private async addImage(placeId: string, imageId: string, imageUrl: string, maxImages: number) {
    try {
      return await this.places.addImage(placeId, imageId, imageUrl, maxImages);
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_IMAGE_LIMIT_REACHED") {
        throw new PlaceMediaError(
          "PLACE_IMAGE_LIMIT_REACHED",
          `This gallery is already at its ${maxImages}-photo limit`,
        );
      }
      throw error;
    }
  }
}
