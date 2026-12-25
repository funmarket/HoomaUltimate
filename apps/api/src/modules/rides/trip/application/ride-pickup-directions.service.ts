import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { calculateDrivingRoute } from "../../../routing/application/calculate-driving-route.js";
import type { RoutingProvider } from "../../../routing/application/routing-provider.js";
import { RideError } from "../../shared/domain/ride-error.js";
import type { RideRequestResponseRepository } from "../../matching/application/ride-request-response.repository.js";

/** The only Ride read this service needs: the owner's shared pickup for the selected driver. */
export type RideSharedPickupReader = Pick<RideRequestResponseRepository, "getSharedPickup">;

/**
 * Driving directions for the SELECTED driver to the Request owner's shared pickup. Authorization is
 * the existing Ride consent, read server-side only: the response is ACCEPTED, the Request is MATCHED
 * and the owner's `meetingPointSharedAt` share is live. The caller supplies only their own current
 * position, never stored or logged; no pickup coordinate ever comes from the client. Every call
 * re-reads the share, and a route is discarded when the share is revoked, the Request closes or the
 * pickup changes while the provider was working. With no provider nothing is calculated or estimated.
 */
export class RidePickupDirectionsService {
  constructor(
    private readonly sharedPickups: RideSharedPickupReader,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The shared pickup as a venue; a 404 when this driver holds no live share (access lost). */
  async getVenue(driverUserId: string, rideRequestId: string): Promise<DirectionsVenue> {
    return (await this.readShare(driverUserId, rideRequestId)).venue;
  }

  private async readShare(driverUserId: string, rideRequestId: string) {
    const pickup = await this.sharedPickups.getSharedPickup({ rideRequestId, driverUserId });
    if (!pickup) {
      throw new RideError("RIDE_REQUEST_RESPONSE_NOT_FOUND", "Ride request response not found");
    }
    const venue: DirectionsVenue = {
      coordinates: { latitude: pickup.latitude, longitude: pickup.longitude },
      label: pickup.label,
      address: "",
      routingAvailable: this.drivingRoutes !== undefined,
    };
    return { venue, grant: pickup.sharedAt.getTime() };
  }

  async getDrivingDirections(
    driverUserId: string,
    rideRequestId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    const { venue, grant } = await this.readShare(driverUserId, rideRequestId);
    if (!this.drivingRoutes) return { ok: false, reason: "UNAVAILABLE" };

    const result = await calculateDrivingRoute(
      this.drivingRoutes,
      { profile: "DRIVING", points: [origin, venue.coordinates] },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    // Consent can end while the provider works: the route is released only if the same grant is live.
    // A revoke followed by a new share (even of the same pickup) is a different grant instant.
    const current = await this.readShare(driverUserId, rideRequestId);
    if (
      signal.aborted ||
      current.grant !== grant ||
      current.venue.coordinates.latitude !== venue.coordinates.latitude ||
      current.venue.coordinates.longitude !== venue.coordinates.longitude
    ) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    return result;
  }
}
