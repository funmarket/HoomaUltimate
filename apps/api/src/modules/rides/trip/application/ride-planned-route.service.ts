import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type {
  PublicRideMapLocation,
  RideDepartureBasis,
  RidePlannedRouteResult,
  RideStop,
} from "@hooma/contracts/rides";
import { calculateDrivingRoute } from "../../../routing/application/calculate-driving-route.js";
import type { RoutingProvider } from "../../../routing/application/routing-provider.js";

/** The narrow Ride reads this service needs; `RideOfferService` and `RideLocationService` provide them. */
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
  getOfferStops(
    driverUserId: string,
    rideOfferId: string,
  ): Promise<{ readonly items: readonly RideStop[] }>;
  getPublicOfferMapLocation(rideOfferId: string): Promise<PublicRideMapLocation | null>;
};

type Journey = {
  readonly status: string;
  readonly departureAt: string;
  readonly origin: GeographicCoordinates;
  /** The declared stops that have a point, in journey order. A stop known only by name is not routed. */
  readonly stops: readonly GeographicCoordinates[];
  readonly destination: { readonly label: string } & GeographicCoordinates;
  readonly basis: RideDepartureBasis;
};

const LIVE_STATUSES = new Set(["OPEN", "FULL", "DEPARTED"]);

/**
 * The Offer owner's own planned route: their saved private origin, through their stops, to the Offer's
 * public destination.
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
    const [destination, stops] = await Promise.all([
      this.rides.getPublicOfferMapLocation(rideOfferId),
      this.rides.getOfferStops(driverUserId, rideOfferId),
    ]);
    if (!destination) return null;
    const departureMs = Date.parse(offer.departureAt);
    const scheduled =
      offer.status !== "DEPARTED" && Number.isFinite(departureMs) && departureMs > this.now();
    return {
      status: offer.status,
      departureAt: offer.departureAt,
      origin: {
        latitude: offer.originLocation.latitude,
        longitude: offer.originLocation.longitude,
      },
      stops: stops.items.flatMap(({ latitude, longitude }) =>
        latitude === null || longitude === null ? [] : [{ latitude, longitude }],
      ),
      destination: {
        label: destination.label,
        latitude: destination.latitude,
        longitude: destination.longitude,
      },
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
      {
        profile: "DRIVING",
        points: [
          journey.origin,
          ...journey.stops,
          { latitude: journey.destination.latitude, longitude: journey.destination.longitude },
        ],
      },
      { signal, timeoutMs: 5_000 },
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
    }

    const current = await this.readJourney(driverUserId, rideOfferId).catch(() => null);
    if (!current || signal.aborted || JSON.stringify(current) !== JSON.stringify(journey)) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    return {
      ok: true,
      route: result.route,
      departureBasis: journey.basis,
      destination: journey.destination,
    };
  }
}
