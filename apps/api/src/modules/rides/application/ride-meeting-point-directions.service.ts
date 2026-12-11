import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { calculateDrivingRoute } from "../../routing/application/calculate-driving-route.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";
import { RideError } from "../domain/ride-error.js";

/** The one Ride read this service needs; `RideService.getMeetingPoint` provides it. */
export type RideMeetingPointReader = {
  /** Throws RIDE_MEETING_POINT_FORBIDDEN unless the viewer is the driver or the accepted passenger of a live participation. */
  getMeetingPoint(
    viewerUserId: string,
    participationId: string,
  ): Promise<{
    readonly label: string;
    readonly latitude: number | null;
    readonly longitude: number | null;
  }>;
};

/**
 * Driving directions from a participant's own current position to the Offer participation's agreed
 * meeting point. Authorization is the existing participation meeting-point read: the driver or that
 * accepted passenger of a live participation, scoped to that participation alone, so no other
 * passenger of the same Offer can address it. The meeting point is read server-side only, the caller
 * supplies only their own position (never stored or logged), and the route is released only if the
 * same meeting point is still authorized when the provider answers.
 */
export class RideMeetingPointDirectionsService {
  constructor(
    private readonly meetingPoints: RideMeetingPointReader,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The meeting point as a venue; the existing forbidden error when this viewer holds no live access. */
  async getVenue(viewerUserId: string, participationId: string): Promise<DirectionsVenue> {
    const point = await this.meetingPoints.getMeetingPoint(viewerUserId, participationId);
    if (point.latitude === null || point.longitude === null) {
      throw new RideError(
        "RIDE_MEETING_POINT_NOT_AVAILABLE",
        "Ride meeting point coordinates are not available",
      );
    }
    return {
      coordinates: { latitude: point.latitude, longitude: point.longitude },
      label: point.label,
      address: "",
      routingAvailable: this.drivingRoutes !== undefined,
    };
  }

  async getDrivingDirections(
    viewerUserId: string,
    participationId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    const venue = await this.getVenue(viewerUserId, participationId);
    if (!this.drivingRoutes) return { ok: false, reason: "UNAVAILABLE" };

    const result = await calculateDrivingRoute(
      this.drivingRoutes,
      { profile: "DRIVING", points: [origin, venue.coordinates] },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    // Cancellation, completion or a changed meeting point end this access: re-read after the await.
    const current = await this.getVenue(viewerUserId, participationId);
    if (
      signal.aborted ||
      current.label !== venue.label ||
      current.coordinates.latitude !== venue.coordinates.latitude ||
      current.coordinates.longitude !== venue.coordinates.longitude
    ) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    return result;
  }
}
