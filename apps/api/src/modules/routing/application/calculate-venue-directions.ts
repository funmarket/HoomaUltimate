import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { calculateDrivingRoute } from "./calculate-driving-route.js";
import type { RoutingProvider } from "./routing-provider.js";

const VENUE_ROUTE_TIMEOUT_MS = 5_000;

/**
 * The one driving-directions-to-a-venue flow shared by every domain that owns an authorized venue
 * (Places, Pitch, Events, Athletes). The calling domain keeps its own authorization and venue
 * resolution through `readVenue`; routing keeps geometry and metrics. Nothing here estimates a
 * distance or duration, and the caller's origin is used only for this calculation.
 *
 * A route must not outlive the venue or the viewer's access it was calculated for, so the venue is
 * read again after the provider await and the result is discarded if it changed, is no longer
 * available, or the request was cancelled. `recheckVenue` defaults to `readVenue`, so an owner that
 * throws a typed refusal when access is lost (Events, Athletes) keeps that refusal; an owner whose
 * venue is public data (Places, Pitch) passes a reader that reports loss as null instead.
 */
export async function calculateVenueDirections(
  provider: RoutingProvider | undefined,
  readVenue: () => Promise<DirectionsVenue | null>,
  origin: GeographicCoordinates,
  signal: AbortSignal,
  recheckVenue: () => Promise<DirectionsVenue | null> = readVenue,
): Promise<DrivingDirectionsResult> {
  const venue = await readVenue();
  if (!venue || !provider) return { ok: false, reason: "UNAVAILABLE" };

  const result = await calculateDrivingRoute(
    provider,
    { profile: "DRIVING", points: [origin, venue.coordinates] },
    { signal, timeoutMs: VENUE_ROUTE_TIMEOUT_MS },
  );
  if (!result.ok) {
    return { ok: false, reason: result.reason === "NO_ROUTE" ? "NO_ROUTE" : "UNAVAILABLE" };
  }

  const current = await recheckVenue();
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

/**
 * The venue of an approved public Place: its saved location, or null without valid coordinates
 * (zero is valid). Shared by every domain whose venue is a canonical Place.
 */
export function directionsVenueFromPlace(
  place: {
    readonly name: string;
    readonly address: string;
    readonly latitude: number | null;
    readonly longitude: number | null;
  },
  routingAvailable: boolean,
): DirectionsVenue | null {
  if (!isGeographicCoordinates(place)) return null;
  return {
    coordinates: { latitude: place.latitude, longitude: place.longitude },
    label: place.name,
    address: place.address,
    routingAvailable,
  };
}
