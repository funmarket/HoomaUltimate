import { useCallback, useMemo } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { VenueDirections } from "../maps/VenueDirections";
import { createRideApi } from "./api";

/**
 * A participant's own driving route to their participation's agreed meeting point, through the shared
 * journey. The point is private: drawn without map tiles and revalidated while open, so cancellation,
 * completion or a changed meeting point clears the map and any calculated route. The coordination
 * card already previews the point, so the panel adds a map only for a calculated route.
 * `revision` is the meeting point's own last write: when it changes the open panel drops its venue and
 * route at once and reloads, instead of waiting for the next revalidation.
 */
export function RideMeetingPointDirections({
  participationId,
  revision,
}: {
  readonly participationId: string;
  readonly revision: string;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const load = useCallback(
    (signal: AbortSignal) => api.meetingPointDirectionsVenue(participationId, signal),
    // `revision` is a dependency on purpose: a changed point restarts loading.
    [api, participationId, revision],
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
      previewShown
      revalidateWhileOpen
    />
  );
}
