import { useCallback, useMemo } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { VenueDirections } from "../maps/VenueDirections";
import { createRideApi } from "./api";

/**
 * The selected driver's own driving route to the passenger's shared pickup, through the shared
 * journey. The private point is tile-free and revalidated while open, so a revoked share, a cancelled
 * or completed Request or any lost authorization clears the map and any calculated route.
 */
export function RideSharedPickupDirections({
  rideRequestId,
  onAccessLost,
}: {
  readonly rideRequestId: string;
  readonly onAccessLost: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const load = useCallback(
    (signal: AbortSignal) => api.sharedPickupDirectionsVenue(rideRequestId, signal),
    [api, rideRequestId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal) =>
      api.sharedPickupDrivingDirections(rideRequestId, origin, signal),
    [api, rideRequestId],
  );
  return (
    <VenueDirections
      key={rideRequestId}
      summary="Pickup map and directions"
      load={load}
      routeFrom={routeFrom}
      tileFree
      revalidateWhileOpen
      onAccessLost={onAccessLost}
    />
  );
}
