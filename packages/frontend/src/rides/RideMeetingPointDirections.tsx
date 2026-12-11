import { useCallback, useMemo } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { VenueDirections } from "../maps/VenueDirections";
import { createRideApi } from "./api";

/**
 * A participant's own driving route to their participation's agreed meeting point, through the shared
 * journey. The point is private: drawn without map tiles and revalidated while open, so cancellation,
 * completion or a changed meeting point clears the map and any calculated route.
 */
export function RideMeetingPointDirections({
  participationId,
}: {
  readonly participationId: string;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const load = useCallback(
    (signal: AbortSignal) => api.meetingPointDirectionsVenue(participationId, signal),
    [api, participationId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal) =>
      api.meetingPointDrivingDirections(participationId, origin, signal),
    [api, participationId],
  );
  return (
    <VenueDirections
      key={participationId}
      summary="Meeting point map and directions"
      load={load}
      routeFrom={routeFrom}
      tileFree
      revalidateWhileOpen
    />
  );
}
