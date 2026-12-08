import { useCallback, useMemo } from "react";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { VenueDirections } from "../maps/VenueDirections";
import { openStreetMapHref } from "../places/place-map-location";
import { createPitchApi } from "./api";

function pitchMapHref(venue: DirectionsVenue) {
  return openStreetMapHref({
    ...venue.coordinates,
    address: venue.address,
    city: null,
    houma: null,
  });
}

export function PitchVenueDirections({ placeId }: { readonly placeId: string }) {
  const { transport, api: hoomaApi } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const load = useCallback(
    async (signal: AbortSignal): Promise<DirectionsVenue | null> => {
      const venue = await api.directionsVenue(placeId, signal);
      if (!venue?.routingAvailable) return venue;
      // The venue read is public but routing is a signed-in capability. Offer
      // the GPS-first journey only to a signed-in viewer so a guest is never
      // asked for location just to receive a predictable 401.
      const signedIn = await hoomaApi.identity
        .meOptional()
        .then((me) => me !== null)
        .catch(() => false);
      return signedIn ? venue : { ...venue, routingAvailable: false };
    },
    [api, hoomaApi, placeId],
  );
  const routeFrom = useCallback(
    async (
      origin: GeographicCoordinates,
      signal: AbortSignal,
    ): Promise<DrivingDirectionsResult> => {
      try {
        return await api.drivingDirections(placeId, origin, signal);
      } catch (error) {
        // Routing is a signed-in capability; a guest keeps the map and the
        // GPS-first journey and sees the honest "unavailable" state.
        if (error instanceof HoomaApiError && error.status === 401) {
          return { ok: false, reason: "UNAVAILABLE" };
        }
        throw error;
      }
    },
    [api, placeId],
  );
  return (
    <VenueDirections
      key={placeId}
      summary="Venue map and directions"
      load={load}
      routeFrom={routeFrom}
      externalHref={pitchMapHref}
    />
  );
}
