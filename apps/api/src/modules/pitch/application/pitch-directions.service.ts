import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { calculateDrivingRoute } from "../../routing/application/calculate-driving-route.js";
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

  async getDrivingDirections(
    placeId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    const venue = await this.getVenue(placeId);
    if (!venue || !this.drivingRoutes) return { ok: false, reason: "UNAVAILABLE" };

    const result = await calculateDrivingRoute(
      this.drivingRoutes,
      { profile: "DRIVING", points: [origin, venue.coordinates] },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    // A route must not outlive the venue it was calculated for: recheck approval and location.
    const current = await this.getVenue(placeId).catch(() => null);
    if (
      !current ||
      signal.aborted ||
      current.coordinates.latitude !== venue.coordinates.latitude ||
      current.coordinates.longitude !== venue.coordinates.longitude
    ) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    return result;
  }
}
