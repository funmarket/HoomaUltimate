import { useCallback, type ReactNode } from "react";
import type { DirectionsVenue } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { VenueDirections } from "../maps/VenueDirections";
import { openStreetMapHref } from "../places/place-map-location";
import { useEventApi } from "./useEventApi";

function eventMapHref(venue: DirectionsVenue) {
  return openStreetMapHref({
    ...venue.coordinates,
    address: venue.address,
    city: null,
    houma: null,
  });
}

export function EventVenueDirections({
  eventId,
  summary = "Venue map and directions",
  summaryClassName,
}: {
  readonly eventId: string;
  readonly summary?: ReactNode;
  readonly summaryClassName?: string;
}) {
  const api = useEventApi();
  const load = useCallback(
    (signal: AbortSignal) => api.directionsVenue(eventId, signal),
    [api, eventId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal) =>
      api.drivingDirections(eventId, origin, signal),
    [api, eventId],
  );
  return (
    <VenueDirections
      key={eventId}
      summary={summary}
      summaryClassName={summaryClassName}
      load={load}
      routeFrom={routeFrom}
      externalHref={eventMapHref}
      markerSrc="/brand/map-pin-play-venue.svg"
    />
  );
}
