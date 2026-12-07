import type {
  GeographicCoordinates,
  GeoJsonPosition,
} from "@hooma/contracts/geolocation/coordinates";

export type DrivingRouteRequest = {
  readonly profile: "DRIVING";
  /** Origin, intermediate stops in the requested order, then destination. */
  readonly points: readonly GeographicCoordinates[];
};

export type DrivingRoute = {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly geometry: {
    readonly type: "LineString";
    readonly coordinates: readonly Readonly<GeoJsonPosition>[];
  };
  readonly calculatedAt: number;
};

const providerFailures = [
  "NO_ROUTE",
  "UNAVAILABLE",
  "RATE_LIMITED",
  "TIMEOUT",
  "INVALID_RESPONSE",
] as const;
type ProviderFailure = (typeof providerFailures)[number];

export function isProviderFailure(value: unknown): value is ProviderFailure {
  return providerFailures.some((reason) => reason === value);
}

export type RoutingProviderResult =
  | { readonly ok: true; readonly payload: unknown }
  | { readonly ok: false; readonly reason: ProviderFailure };

export type RouteCalculationResult =
  | { readonly ok: true; readonly route: DrivingRoute }
  | { readonly ok: false; readonly reason: ProviderFailure | "INVALID_REQUEST" | "CANCELLED" };

export interface RoutingProvider {
  /**
   * Calculate a motor-vehicle route through the points in the supplied order.
   * Adapt the response to meters, seconds, and two-dimensional GeoJSON road geometry.
   */
  calculate(request: DrivingRouteRequest, signal: AbortSignal): Promise<RoutingProviderResult>;
}
