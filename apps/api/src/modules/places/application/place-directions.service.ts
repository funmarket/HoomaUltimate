import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { calculateVenueDirections } from "../../routing/application/calculate-venue-directions.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";
import type { PlaceService } from "./place.service.js";

/**
 * Places-owned directions to an approved canonical Place. Places resolves only its own approved
 * public Place; geometry and metrics belong to the routing module and exist only when a provider
 * is configured. Nothing here estimates a distance or duration.
 */
export class PlaceDirectionsService {
  constructor(
    private readonly places: Pick<PlaceService, "getPublic">,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The Place's saved location, or null without valid coordinates. 404 if not an approved Place. */
  async getVenue(placeId: string): Promise<DirectionsVenue | null> {
    const place = await this.places.getPublic(placeId);
    if (!isGeographicCoordinates(place)) return null;
    return {
      coordinates: { latitude: place.latitude, longitude: place.longitude },
      label: place.name,
      address: place.address,
      routingAvailable: this.drivingRoutes !== undefined,
    };
  }

  getDrivingDirections(
    placeId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    return calculateVenueDirections(
      this.drivingRoutes,
      () => this.getVenue(placeId),
      origin,
      signal,
      // The venue is public data: losing approval while routing is "unavailable", not an error.
      () => this.getVenue(placeId).catch(() => null),
    );
  }
}
