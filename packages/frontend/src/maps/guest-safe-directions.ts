import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import { HoomaApiError } from "../http";

/**
 * Venue reads are public but routing is a signed-in capability. A guest keeps the map and the
 * GPS-first journey, and is never asked for location just to receive a predictable 401.
 */
export function offerRoutingToSignedIn(
  venue: DirectionsVenue | null,
  signedIn: boolean,
): DirectionsVenue | null {
  if (!venue?.routingAvailable || signedIn) return venue;
  return { ...venue, routingAvailable: false };
}

/** A 401 from the member route is the honest "unavailable" state, not a failure. */
export async function routeOrUnavailableWhenSignedOut(
  calculate: () => Promise<DrivingDirectionsResult>,
): Promise<DrivingDirectionsResult> {
  try {
    return await calculate();
  } catch (error) {
    if (error instanceof HoomaApiError && error.status === 401) {
      return { ok: false, reason: "UNAVAILABLE" };
    }
    throw error;
  }
}
