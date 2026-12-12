import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import {
  calculateVenueDirections,
  directionsVenueFromPlace,
} from "../../routing/application/calculate-venue-directions.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";
import type { GearUpService } from "./gear-up.service.js";

/**
 * Gear Up-owned directions to a public Gear Up shop. Gear Up resolves only its own public shop
 * (its canonical Place location); geometry and metrics belong to the routing module and exist only
 * when a provider is configured. Nothing here estimates a distance or duration.
 */
export class GearUpDirectionsService {
  constructor(
    private readonly shops: Pick<GearUpService, "getPublic">,
    private readonly drivingRoutes?: RoutingProvider,
  ) {}

  /** The shop's saved location, or null without valid coordinates. 404 if not a public shop. */
  async getVenue(placeId: string): Promise<DirectionsVenue | null> {
    const shop = await this.shops.getPublic(placeId);
    return directionsVenueFromPlace(shop.place, this.drivingRoutes !== undefined);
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
      // The shop is public data: losing its listing while routing is "unavailable", not an error.
      () => this.getVenue(placeId).catch(() => null),
    );
  }
}
