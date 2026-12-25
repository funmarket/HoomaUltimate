import { LocationProviderError } from "../../../geolocation/application/location-provider-error.js";
import type { LocationProvider } from "../../../geolocation/application/location-provider.js";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  PublicRideRequest,
} from "@hooma/contracts/rides";
import { RideError } from "../../shared/domain/ride-error.js";
import type { RideOfferService } from "../../offers/application/ride-offer.service.js";
import type { RideDestinationMapLocationReader } from "../../shared/application/ride-reference.readers.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";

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

/** Ride location search, reverse lookup and public destination map reads. */
export class RideLocationService {
  constructor(
    private readonly offerService: Pick<RideOfferService, "getPublicOffer">,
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
}
