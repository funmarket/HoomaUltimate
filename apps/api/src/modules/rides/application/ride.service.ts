import { LocationProviderError } from "../../geolocation/application/location-provider-error.js";
import type { LocationProvider } from "../../geolocation/application/location-provider.js";
import {
  inspectMedia,
  MediaProcessingError,
  PHOTO_STANDARD,
  type MediaInputContentType,
} from "@hooma/media-processing";
import type { ObjectStorage, StoredObject } from "@hooma/storage";
import { randomUUID } from "node:crypto";
import { rideMineQuerySchema } from "@hooma/contracts/rides";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  PublicRideRequest,
  RideMine,
  RideMineListQuery,
  RideMineQuery,
} from "@hooma/contracts/rides";
import { RideError } from "../domain/ride-error.js";
import type { RideOfferService } from "./ride-offer.service.js";
import { requireRideOfferOwner } from "./ride-offer-owner.js";
import type { RideOfferRepository, RideParticipationRepository } from "./ride-offer.repository.js";
import type { RideDestinationMapLocationReader } from "./ride-reference.readers.js";
import type {
  RideVehiclePhotoMetadata,
  RideVehiclePhotoRepository,
} from "./ride-vehicle-photo.repository.js";
import type { RideRequestRepository } from "./ride-request.repository.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";

export interface RideVehiclePhotoUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
}

const RIDE_VEHICLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const RIDE_VEHICLE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export class RideService {
  constructor(
    private readonly offers: RideOfferRepository,
    private readonly requests: RideRequestRepository,
    private readonly participations: RideParticipationRepository,
    private readonly offerService: RideOfferService,
    private readonly vehiclePhotos: RideVehiclePhotoRepository,
    private readonly storage: ObjectStorage | null,
    private readonly locationProvider: LocationProvider | null = null,
    private readonly mapLocationReader: RideDestinationMapLocationReader | null = null,
  ) {}

  async getPublicOfferMapPreview(rideOfferId: string): Promise<RideMapPreviewImage> {
    const mapData = this.mapLocationReader
      ? await this.mapLocationReader.resolvePublicRideDestinationMapLocation(rideOfferId)
      : null;
    if (this.mapLocationReader && !mapData)
      throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const offer = mapData ? null : await this.offerService.getPublicOffer(rideOfferId);
    const title =
      mapData?.destinationLabel ??
      (mapData ? "Destination unavailable" : destinationLabelForPreview(offer!.destination));
    const location = mapData?.location ?? null;
    return renderRideMapPreviewSvgImage({
      badge: "SCHEMATIC PREVIEW",
      title,
      subtitle: `${mapData?.originAreaLabel ?? offer!.originAreaLabel} → ${title}`,
      callout: title,
      privacyNote: location
        ? "Schematic preview using the confirmed public destination coordinates."
        : "Map unavailable; schematic preview is not a geographic map.",
      coordinates: location ? { latitude: location.latitude, longitude: location.longitude } : null,
    });
  }

  async getPublicOfferMapLocation(rideOfferId: string): Promise<PublicRideMapLocation | null> {
    if (!this.mapLocationReader) {
      await this.offerService.getPublicOffer(rideOfferId);
      return null;
    }
    const result =
      await this.mapLocationReader.resolvePublicRideDestinationMapLocation(rideOfferId);
    if (!result) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return result.location;
  }

  async searchRideLocations(query: string, languages: readonly string[] = []) {
    if (!this.locationProvider) {
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is not configured",
      );
    }
    try {
      return await this.locationProvider.searchLocations(query, { languages });
    } catch (error) {
      if (error instanceof LocationProviderError)
        console.warn("Ride location provider failure", error.diagnostic);
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is temporarily unavailable",
      );
    }
  }

  async reverseRideLocation(
    latitude: number,
    longitude: number,
    languages: readonly string[] = [],
  ) {
    if (!this.locationProvider) {
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is not configured",
      );
    }
    try {
      // A reverse lookup carries a private pickup coordinate; never let the provider cache it
      // (the cache key is the exact coordinate). The shared Maps route makes the same choice.
      return await this.locationProvider.reverseLocation(
        { latitude, longitude },
        { languages, bypassCache: true },
      );
    } catch (error) {
      if (error instanceof LocationProviderError)
        console.warn("Ride location provider failure", error.diagnostic);
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride address lookup is temporarily unavailable",
      );
    }
  }

  async getMyRides(actorUserId: string, input: RideMineQuery = {}): Promise<RideMine> {
    const query = normalizeMineQuery(input);
    const [offers, requests, participations] = await Promise.all([
      this.offers.listForDriver(actorUserId, query),
      this.requests.listForRequester(actorUserId, query),
      this.participations.listForPassenger(actorUserId, query),
    ]);

    return {
      offers,
      requests,
      participations,
    };
  }

  async replaceOfferVehiclePhoto(
    driverUserId: string,
    rideOfferId: string,
    input: RideVehiclePhotoUploadInput,
  ): Promise<RideVehiclePhotoMetadata> {
    await this.requireOfferOwner(driverUserId, rideOfferId);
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
    await this.requireOfferOwner(driverUserId, rideOfferId);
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

  private requireOfferOwner(driverUserId: string, rideOfferId: string) {
    return requireRideOfferOwner(this.offers, driverUserId, rideOfferId);
  }
}

function destinationLabelForPreview(
  destination: PublicRideOffer["destination"] | PublicRideRequest["destination"],
): string {
  switch (destination.type) {
    case "EVENT":
      return `Event ${destination.title}`;
    case "PLACE":
      return destination.name;
    case "CUSTOM":
      return destination.label;
  }
}

function normalizeMineQuery(input: RideMineQuery): RideMineListQuery {
  return rideMineQuerySchema.parse(input);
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
