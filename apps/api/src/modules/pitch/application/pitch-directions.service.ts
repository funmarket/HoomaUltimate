import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { calculateVenueDirections } from "../../routing/application/calculate-venue-directions.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";
import type { ApprovedPitchReader } from "./approved-pitch.reader.js";

/**
 * Pitch-owned directions to an approved Pitch venue. Pitch only resolves its own approved venue
 * (through the existing approved-Pitch read, which carries the canonical Place location); routing
 * geometry and metrics belong to the routing module and are present only when a provider is
 * configured. Nothing here estimates a distance or duration.
 */
export class PitchDirectionsService {
  constructor(
    private readonly approvedPitches: Pick<ApprovedPitchReader, "getApproved">,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The venue's saved location, or null when the Place has no valid coordinates. 404 if not an approved Pitch. */
  async getVenue(placeId: string): Promise<DirectionsVenue | null> {
    const { place } = await this.approvedPitches.getApproved(placeId);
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
