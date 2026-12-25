import {
  inspectMedia,
  MediaProcessingError,
  PHOTO_STANDARD,
  type MediaInputContentType,
} from "@hooma/media-processing";
import type { ObjectStorage, StoredObject } from "@hooma/storage";
import { randomUUID } from "node:crypto";
import { RideError } from "../../shared/domain/ride-error.js";
import type { RideOfferService } from "./ride-offer.service.js";
import { requireRideOfferOwner } from "./ride-offer-owner.js";
import type { RideOfferRepository } from "./ride-offer.repository.js";
import type {
  RideVehiclePhotoMetadata,
  RideVehiclePhotoRepository,
} from "./ride-vehicle-photo.repository.js";

export interface RideVehiclePhotoUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
}

const RIDE_VEHICLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const RIDE_VEHICLE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** The Offer vehicle photo: owner upload and delete, public and authorized reads. */
export class RideVehiclePhotoService {
  constructor(
    private readonly offers: Pick<RideOfferRepository, "getForOwner">,
    private readonly offerService: Pick<
      RideOfferService,
      "getPublicOffer" | "getAuthorizedOfferHistory"
    >,
    private readonly vehiclePhotos: RideVehiclePhotoRepository,
    private readonly storage: ObjectStorage | null,
  ) {}

  async replaceOfferVehiclePhoto(
    driverUserId: string,
    rideOfferId: string,
    input: RideVehiclePhotoUploadInput,
  ): Promise<RideVehiclePhotoMetadata> {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);
    const contentType = normalizeVehiclePhotoContentType(input.contentType);
    if (!RIDE_VEHICLE_PHOTO_TYPES.has(contentType)) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
        "Ride vehicle photo must be JPEG, PNG, or WebP",
      );
    }
    if (!input.body.byteLength) {
      throw new RideError("RIDE_VEHICLE_PHOTO_REQUIRED", "Ride vehicle photo bytes are required");
    }
    if (input.body.byteLength > RIDE_VEHICLE_PHOTO_MAX_BYTES) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_TOO_LARGE",
        "Ride vehicle photo must be 5 MB or smaller",
      );
    }
    if (!this.storage) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED",
        "Ride vehicle photo storage is not configured",
      );
    }

    try {
      await inspectMedia({
        body: input.body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        maxInputBytes: RIDE_VEHICLE_PHOTO_MAX_BYTES,
      });
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new RideError(
          "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
          "Ride vehicle photo must be a valid JPEG, PNG, or WebP image up to 40 megapixels",
        );
      }
      throw error;
    }

    const photoId = randomUUID();
    const objectKey = rideVehiclePhotoObjectKey(rideOfferId, photoId);
    let uploadedKey: string | null = null;

    try {
      await this.vehiclePhotos.prepareUpload(photoId, rideOfferId, objectKey);
      const stored = await this.storage.put(objectKey, input.body, contentType);
      if (stored.key !== objectKey) {
        throw new Error("Ride vehicle-photo storage returned an unexpected object key");
      }
      uploadedKey = objectKey;
      const current = await this.vehiclePhotos.replacePreparedUploadForOwner({
        photoId,
        rideOfferId,
        driverUserId,
        photo: {
          objectKey: stored.key,
          contentType: stored.contentType,
          sizeBytes: stored.sizeBytes,
        },
      });
      if (!current) {
        throw new RideError("RIDE_OFFER_NOT_MUTABLE", "Ride offer is closed to photo changes");
      }
      uploadedKey = null;
      return publicVehiclePhotoMetadata(current);
    } catch (error) {
      if (uploadedKey) {
        try {
          await this.storage.remove(uploadedKey);
        } catch {
          // The durable pre-write reconciliation intent remains pending.
        }
      }
      if (error instanceof RideError) throw error;
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED",
        "Ride vehicle photo could not be saved",
      );
    }
  }

  async deleteOfferVehiclePhoto(driverUserId: string, rideOfferId: string): Promise<void> {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);
    const deleted = await this.vehiclePhotos.deleteForOwner(rideOfferId, driverUserId);
    if (!deleted) {
      throw new RideError("RIDE_VEHICLE_PHOTO_NOT_FOUND", "Ride vehicle photo not found");
    }
  }

  async getPublicOfferVehiclePhoto(rideOfferId: string): Promise<StoredObject> {
    await this.offerService.getPublicOffer(rideOfferId);
    return this.readOfferVehiclePhoto(rideOfferId);
  }

  async getAuthorizedOfferVehiclePhoto(
    viewerUserId: string,
    rideOfferId: string,
  ): Promise<StoredObject> {
    await this.offerService.getAuthorizedOfferHistory(viewerUserId, rideOfferId);
    return this.readOfferVehiclePhoto(rideOfferId);
  }

  private async readOfferVehiclePhoto(rideOfferId: string): Promise<StoredObject> {
    const metadata = await this.vehiclePhotos.getForOffer(rideOfferId);
    if (!metadata) {
      throw new RideError("RIDE_VEHICLE_PHOTO_NOT_FOUND", "Ride vehicle photo not found");
    }
    if (!this.storage) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED",
        "Ride vehicle photo storage is not configured",
      );
    }
    try {
      return await this.storage.get(metadata.objectKey);
    } catch {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_UNAVAILABLE",
        "Ride vehicle photo is temporarily unavailable",
      );
    }
  }
}

function normalizeVehiclePhotoContentType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function rideVehiclePhotoObjectKey(rideOfferId: string, photoId: string): string {
  return `ride-offer-vehicles/${rideOfferId}/${photoId}`;
}

function publicVehiclePhotoMetadata(photo: RideVehiclePhotoMetadata): RideVehiclePhotoMetadata {
  return {
    id: photo.id,
    rideOfferId: photo.rideOfferId,
    contentType: photo.contentType,
    sizeBytes: photo.sizeBytes,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
  };
}
