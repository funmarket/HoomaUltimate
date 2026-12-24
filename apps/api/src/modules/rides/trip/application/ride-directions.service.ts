import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import { calculateDrivingRoute } from "../../../routing/application/calculate-driving-route.js";
import type { RoutingProvider } from "../../../routing/application/routing-provider.js";

/** A Ride's public destination, read through the Ride service's own public projections. */
export type RideDirectionsTarget =
  | { readonly kind: "offer"; readonly id: string }
  | { readonly kind: "request"; readonly id: string };

/** The narrow Ride reads this service needs; `RideOfferService`, `RideRequestService` and `RideLocationService` provide them. */
export type RideDestinationReader = {
  getPublicOfferMapLocation(rideOfferId: string): Promise<PublicRideMapLocation | null>;
  getPublicRequest(rideRequestId: string): Promise<{
    readonly destinationLocation?: PublicRideMapLocation | null | undefined;
  }>;
};

/**
 * Ride-owned driving directions to a Ride's public destination. Ride resolves only the public
 * destination point it already publishes (DR-08.1); the caller supplies only their own origin, which
 * is never stored or logged. Routing geometry and metrics come from the routing module and exist
 * only when a provider is configured: nothing here estimates a distance, duration or path. Private
 * pickup, origin and meeting points are never read or routed here.
 */
export class RideDirectionsService {
  constructor(
    private readonly destinations: RideDestinationReader,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The public destination, or null when the Ride has no valid public map point. */
  async getVenue(target: RideDirectionsTarget): Promise<DirectionsVenue | null> {
    const location =
      target.kind === "offer"
        ? await this.destinations.getPublicOfferMapLocation(target.id)
        : ((await this.destinations.getPublicRequest(target.id)).destinationLocation ?? null);
    if (!location) return null;
    return {
      coordinates: { latitude: location.latitude, longitude: location.longitude },
      label: location.label,
      address: "",
      routingAvailable: this.drivingRoutes !== undefined,
    };
  }

  async getDrivingDirections(
    target: RideDirectionsTarget,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    const venue = await this.getVenue(target);
    if (!venue || !this.drivingRoutes) return { ok: false, reason: "UNAVAILABLE" };

    const result = await calculateDrivingRoute(
      this.drivingRoutes,
      { profile: "DRIVING", points: [origin, venue.coordinates] },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    // A route must not outlive the Ride state it was calculated for: recheck the public destination.
    const current = await this.getVenue(target).catch(() => null);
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
