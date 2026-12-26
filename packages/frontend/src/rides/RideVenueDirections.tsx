import { useCallback, useMemo } from "react";
import type {
  DirectionsVenue,
  DrivingDirectionsResult,
  DrivingRoute,
} from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { VenueDirections } from "../maps/VenueDirections";
import { openStreetMapHref } from "../places/place-map-location";
import { createRideApi, type RideDirectionsTarget } from "./api";

function destinationHref(venue: DirectionsVenue) {
  return openStreetMapHref({
    ...venue.coordinates,
    address: venue.label,
    city: null,
    houma: null,
  });
}

/**
 * Driving directions to a Ride's public destination through the shared journey. The viewer's own
 * device position is the origin; private pickup, origin and meeting points are never involved.
 */
export function RideVenueDirections({
  target,
  onRoute,
}: {
  readonly target: RideDirectionsTarget;
  /** Draws the calculated route on the Ride page's own map. */
  readonly onRoute: (geometry: DrivingRoute["geometry"] | null) => void;
}) {
  const { transport, api: hoomaApi } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const { kind, id } = target;
  const load = useCallback(
    async (signal: AbortSignal): Promise<DirectionsVenue | null> => {
      const venue = await api.directionsVenue({ kind, id }, signal);
      if (!venue?.routingAvailable) return venue;
      // The venue read is public but routing is a signed-in capability: never ask a guest for location
      // just to receive a predictable 401.
      const signedIn = await hoomaApi.identity
        .meOptional()
        .then((me) => me !== null)
        .catch(() => false);
      return signedIn ? venue : { ...venue, routingAvailable: false };
    },
    [api, hoomaApi, kind, id],
  );
  const routeFrom = useCallback(
    async (
      origin: GeographicCoordinates,
      signal: AbortSignal,
    ): Promise<DrivingDirectionsResult> => {
      try {
        return await api.drivingDirections({ kind, id }, origin, signal);
      } catch (error) {
        if (error instanceof HoomaApiError && error.status === 401) {
          return { ok: false, reason: "UNAVAILABLE" };
        }
        throw error;
      }
    },
    [api, kind, id],
  );
  return (
    <VenueDirections
      key={`${kind}:${id}`}
      summary="Destination directions"
      summaryClassName="ride-button"
      load={load}
      routeFrom={routeFrom}
      externalHref={destinationHref}
      onRoute={onRoute}
    />
  );
}
