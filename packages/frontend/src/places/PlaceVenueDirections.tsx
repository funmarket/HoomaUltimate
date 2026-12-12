import { useCallback, useMemo } from "react";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import {
  offerRoutingToSignedIn,
  routeOrUnavailableWhenSignedOut,
} from "../maps/guest-safe-directions";
import { VenueDirections } from "../maps/VenueDirections";
import { createPlacesApi } from "./api";
import { openStreetMapHref } from "./place-map-location";

function placeMapHref(venue: DirectionsVenue) {
  return openStreetMapHref({
    ...venue.coordinates,
    address: venue.address,
    city: null,
    houma: null,
  });
}

export function PlaceVenueDirections({ placeId }: { readonly placeId: string }) {
  const { transport, api: hoomaApi } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const load = useCallback(
    async (signal: AbortSignal): Promise<DirectionsVenue | null> => {
      const venue = await api.directionsVenue(placeId, signal);
      if (!venue?.routingAvailable) return venue;
      const signedIn = await hoomaApi.identity
        .meOptional()
        .then((me) => me !== null)
        .catch(() => false);
      return offerRoutingToSignedIn(venue, signedIn);
    },
    [api, hoomaApi, placeId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal): Promise<DrivingDirectionsResult> =>
      routeOrUnavailableWhenSignedOut(() => api.drivingDirections(placeId, origin, signal)),
    [api, placeId],
  );
  return (
    <VenueDirections
      key={placeId}
      summary="Venue map and directions"
      load={load}
      routeFrom={routeFrom}
      externalHref={placeMapHref}
    />
  );
}
