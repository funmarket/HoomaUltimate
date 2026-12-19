import type { RideCommunityKind, RideCommunityTargets } from "@hooma/contracts/rides";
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
  RideOfferCreateInput,
  RideOfferForOwner,
  RideOfferStatus,
  RideOfferUpdateInput,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import { RideError } from "../domain/ride-error.js";
import type { RideJourneyValidator } from "./ride-journey.validator.js";
import { type ResolvedRidePickup } from "./ride-journey.validator.js";
import { normalizeLimit } from "./ride-list-limit.js";
import { requireRideOfferOwner } from "./ride-offer-owner.js";
import { withRidePolicy } from "./ride-with-policy.js";
import type {
  RideOfferCreateRecord,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideOfferUpdateRecord,
  RideParticipationRepository,
} from "./ride-offer.repository.js";
import type { RideDestinationMapLocationReader } from "./ride-reference.readers.js";
import type {
  RideVehiclePhotoMetadata,
  RideVehiclePhotoRepository,
} from "./ride-vehicle-photo.repository.js";
import type { RideRequestRepository } from "./ride-request.repository.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";

type PublicRideOfferListInput = Omit<RideOfferListInput, "limit"> & { readonly limit?: number };
export interface RideVehiclePhotoUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
}

const RIDE_VEHICLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const RIDE_VEHICLE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function pickupWriteFields(pickup: ResolvedRidePickup) {
  return {
    originLocation: pickup.location,
    originPlaceId: pickup.placeId,
    originEventId: pickup.eventId,
  };
}

export class RideService {
  constructor(
    private readonly offers: RideOfferRepository,
    private readonly requests: RideRequestRepository,
    private readonly participations: RideParticipationRepository,
    private readonly journey: RideJourneyValidator,
    private readonly userPresentations: UserPresentationReader,
    private readonly vehiclePhotos: RideVehiclePhotoRepository,
    private readonly storage: ObjectStorage | null,
    private readonly locationProvider: LocationProvider | null = null,
    private readonly mapLocationReader: RideDestinationMapLocationReader | null = null,
  ) {}

  listPublicOffers(input: PublicRideOfferListInput = {}) {
    return this.offers.listPublic(normalizeOfferListInput(input));
  }

  async getPublicOffer(rideOfferId: string) {
    const offer = await this.offers.getPublic(rideOfferId);
    if (!offer) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return offer;
  }

  async getAuthorizedOfferHistory(viewerUserId: string, rideOfferId: string) {
    const offer = await this.offers.getAuthorizedHistory(rideOfferId, viewerUserId);
    if (!offer) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return offer;
  }

  /** The Offer's stops with their points, for the driver and an accepted passenger only. */
  async getOfferStops(viewerUserId: string, rideOfferId: string) {
    const stops = await this.offers.listStopsForViewer(rideOfferId, viewerUserId);
    if (!stops) {
      throw new RideError(
        "RIDE_STOPS_FORBIDDEN",
        "Stop locations are visible only to the driver and accepted passengers",
      );
    }
    return { items: stops };
  }

  async getMyOffer(driverUserId: string, rideOfferId: string) {
    return this.withRideOfferPresentations(await this.requireOfferOwner(driverUserId, rideOfferId));
  }

  async getPrivateOfferOrigin(viewerUserId: string, rideOfferId: string) {
    const location = await this.offers.getPrivateOriginForViewer(rideOfferId, viewerUserId);
    if (!location)
      throw new RideError("RIDE_PRIVATE_LOCATION_FORBIDDEN", "Private Ride origin is unavailable");
    return location;
  }

  async createOffer(driverUserId: string, input: RideOfferCreateInput) {
    const destination = await this.journey.validateDestination(input.destination);
    const pickup = await this.journey.resolvePickup(input.originLocation);
    await this.journey.assertJourney({
      context: input.context ?? "MATCHDAY",
      matchDayLeg: input.matchDayLeg ?? null,
      endpointPolicy: null,
      destination: input.destination,
      destinationEventType: destination.eventType,
      pickup,
    });
    const offer = await withRidePolicy(() =>
      this.offers.create(driverUserId, {
        ...input,
        ...pickupWriteFields(pickup),
      } satisfies RideOfferCreateRecord),
    );
    return this.withRideOfferPresentations(offer);
  }

  async updateOffer(driverUserId: string, rideOfferId: string, input: RideOfferUpdateInput) {
    await this.requireOfferOwner(driverUserId, rideOfferId);
    const state = await this.offers.getJourneyState(rideOfferId, driverUserId);
    if (!state) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const { originLocation, ...fields } = input;
    const pickup = await this.journey.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: originLocation,
    });
    const pickupWrite = originLocation !== undefined && pickup ? pickupWriteFields(pickup) : {};

    return withRidePolicy(async () => {
      const updated = await this.offers.update(rideOfferId, driverUserId, {
        ...fields,
        ...pickupWrite,
      } satisfies RideOfferUpdateRecord);
      if (!updated) {
        throw new RideError(
          "RIDE_OFFER_NOT_MUTABLE",
          "Ride offer cannot be changed in its current state",
        );
      }
      return this.withRideOfferPresentations(updated);
    });
  }

  cancelOffer(driverUserId: string, rideOfferId: string) {
    return this.setOfferStatus(driverUserId, rideOfferId, "CANCELLED");
  }

  departOffer(driverUserId: string, rideOfferId: string) {
    return this.setOfferStatus(driverUserId, rideOfferId, "DEPARTED");
  }

  /** Ends the ride. `early` records an explicit early termination; it is never inferred from unboarded seats. */
  completeOffer(driverUserId: string, rideOfferId: string, early = false) {
    return this.setOfferStatus(driverUserId, rideOfferId, "COMPLETED", { endedEarly: early });
  }

  async getPublicOfferMapPreview(rideOfferId: string): Promise<RideMapPreviewImage> {
    const mapData = this.mapLocationReader
      ? await this.mapLocationReader.resolvePublicRideDestinationMapLocation(rideOfferId)
      : null;
    if (this.mapLocationReader && !mapData)
      throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const offer = mapData ? null : await this.getPublicOffer(rideOfferId);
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
      await this.getPublicOffer(rideOfferId);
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

  async getOfferCommunityTargets(userId: string, offerId: string) {
    const [targets, hoomas, athletes] = await Promise.all([
      this.offers.getCommunityTargets(userId, offerId),
      this.communityMemberships.listActiveMembershipCommunities(userId),
      this.communityMemberships.listActiveMembershipAthletes?.(userId) ?? [],
    ]);
    return { ...targets, communities: [...hoomas, ...athletes] };
  }

  async setOfferCommunityTargets(userId: string, offerId: string, targets: RideCommunityTargets) {
    return this.offers.setCommunityTargets(userId, offerId, targets);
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
    await this.getPublicOffer(rideOfferId);
    return this.readOfferVehiclePhoto(rideOfferId);
  }

  async getAuthorizedOfferVehiclePhoto(
    viewerUserId: string,
    rideOfferId: string,
  ): Promise<StoredObject> {
    await this.getAuthorizedOfferHistory(viewerUserId, rideOfferId);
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

  private async setOfferStatus(
    driverUserId: string,
    rideOfferId: string,
    status: RideOfferStatus,
    options: { readonly endedEarly?: boolean } = {},
  ) {
    await this.requireOfferOwner(driverUserId, rideOfferId);

    return withRidePolicy(async () => {
      const updated = await this.offers.updateStatus(rideOfferId, driverUserId, status, options);
      if (!updated) {
        throw new RideError(
          "RIDE_OFFER_STATUS_NOT_CHANGED",
          "Ride offer status could not be changed",
        );
      }
      return this.withRideOfferPresentations(updated);
    });
  }

  private requireOfferOwner(driverUserId: string, rideOfferId: string) {
    return requireRideOfferOwner(this.offers, driverUserId, rideOfferId);
  }

  private async withRideOfferPresentations(
    offer: RideOfferForOwnerRecord,
  ): Promise<RideOfferForOwner> {
    const presentations = await this.userPresentations.findByUserIds(
      offer.participations.map((participation) => participation.passengerUserId),
    );
    const presentationByUserId = new Map(
      presentations.map((presentation) => [
        presentation.userId,
        {
          displayName: presentation.displayName,
          username: presentation.username,
          photoUrl: presentation.photoUrl,
        },
      ]),
    );
    return {
      ...offer,
      participations: offer.participations.map((participation) => ({
        ...participation,
        passenger: presentationByUserId.get(participation.passengerUserId) ?? null,
      })),
    };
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

function normalizeOfferListInput(input: PublicRideOfferListInput): RideOfferListInput {
  return { ...input, limit: normalizeLimit(input.limit) };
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
