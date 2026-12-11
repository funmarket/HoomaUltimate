import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type {
  PublicRideMapLocation,
  RideDepartureBasis,
  RidePlannedRouteResult,
} from "@hooma/contracts/rides";
import { calculateDrivingRoute } from "../../routing/application/calculate-driving-route.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";

/** The narrow Ride reads this service needs; `RideService` provides them. */
export type RidePlannedRouteReader = {
  /** The driver's own Offer; throws RIDE_OFFER_MANAGE_FORBIDDEN for anyone else, passengers included. */
  getMyOffer(
    driverUserId: string,
    rideOfferId: string,
  ): Promise<{
    readonly status: string;
    readonly departureAt: string;
    readonly originLocation?: GeographicCoordinates | null | undefined;
  }>;
  getPublicOfferMapLocation(rideOfferId: string): Promise<PublicRideMapLocation | null>;
};

type Journey = {
  readonly origin: GeographicCoordinates;
  readonly destination: GeographicCoordinates;
  readonly basis: RideDepartureBasis;
};

const LIVE_STATUSES = new Set(["OPEN", "FULL", "DEPARTED"]);

/**
 * The Offer owner's own planned route: their saved private origin to the Offer's public destination.
 * Only the owner can address it and no coordinate comes from the client. A future departure is the
 * SCHEDULED basis; a departed or overdue Offer has no recorded actual start, so its basis is the
 * calculation time (IMMEDIATE). Ended Offers have no route. Nothing is estimated without a provider,
 * and a route is discarded when the journey changed while the provider was working.
 */
export class RidePlannedRouteService {
  constructor(
    private readonly rides: RidePlannedRouteReader,
    private readonly drivingRoutes?: RoutingProvider,
    private readonly now: () => number = Date.now,
  ) {}

  private async readJourney(driverUserId: string, rideOfferId: string): Promise<Journey | null> {
    const offer = await this.rides.getMyOffer(driverUserId, rideOfferId);
    if (!LIVE_STATUSES.has(offer.status) || !offer.originLocation) return null;
    const destination = await this.rides.getPublicOfferMapLocation(rideOfferId);
    if (!destination) return null;
    const departureMs = Date.parse(offer.departureAt);
    const scheduled =
      offer.status !== "DEPARTED" && Number.isFinite(departureMs) && departureMs > this.now();
    return {
      origin: {
        latitude: offer.originLocation.latitude,
        longitude: offer.originLocation.longitude,
      },
      destination: { latitude: destination.latitude, longitude: destination.longitude },
      basis: scheduled
        ? { kind: "SCHEDULED", departureAt: new Date(departureMs).toISOString() }
        : { kind: "IMMEDIATE" },
    };
  }

  async getPlannedRoute(
    driverUserId: string,
    rideOfferId: string,
    signal: AbortSignal,
  ): Promise<RidePlannedRouteResult> {
    const journey = await this.readJourney(driverUserId, rideOfferId);
    if (!journey || !this.drivingRoutes) return { ok: false, reason: "UNAVAILABLE" };

    const result = await calculateDrivingRoute(
      this.drivingRoutes,
      { profile: "DRIVING", points: [journey.origin, journey.destination] },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    const current = await this.readJourney(driverUserId, rideOfferId).catch(() => null);
    if (
      !current ||
      signal.aborted ||
      current.origin.latitude !== journey.origin.latitude ||
      current.origin.longitude !== journey.origin.longitude ||
      current.destination.latitude !== journey.destination.latitude ||
      current.destination.longitude !== journey.destination.longitude ||
      JSON.stringify(current.basis) !== JSON.stringify(journey.basis)
    ) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    return { ok: true, route: result.route, departureBasis: journey.basis };
  }
}
