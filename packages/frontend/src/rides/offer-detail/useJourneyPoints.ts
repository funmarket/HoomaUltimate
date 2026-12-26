import { useEffect, useMemo, useState } from "react";
import type { RidePrivateLocation, RideStop } from "@hooma/contracts/rides";
import type { JourneyPoint } from "../../maps/DeferredOsmRasterMap";
import type { createRideApi } from "../api";

/**
 * Where the Ride starts and stops on the map. Only its driver and accepted passengers may read these
 * points, so nothing is asked for anyone else; a stop without a point keeps its number and stays unmarked.
 */
export function useJourneyPoints({
  api,
  offerId,
  origin,
  readStops,
  refreshToken,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly offerId: string;
  readonly origin: RidePrivateLocation | null;
  /** This viewer may read the stops, and the Offer has some. */
  readonly readStops: boolean;
  readonly refreshToken: number;
}): readonly JourneyPoint[] {
  const [stops, setStops] = useState<readonly RideStop[]>([]);

  useEffect(() => {
    if (!readStops) return;
    const controller = new AbortController();
    void api
      .offerStops(offerId, controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setStops(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStops([]);
      });
    return () => controller.abort();
  }, [api, offerId, readStops, refreshToken]);

  // Points of another Ride, or of a seat this viewer no longer has, are never shown.
  useEffect(() => () => setStops([]), [offerId, readStops]);

  return useMemo(
    () => [
      ...(origin
        ? [{ label: "Start", latitude: origin.latitude, longitude: origin.longitude }]
        : []),
      ...(readStops ? stops : []).flatMap(({ areaLabel, latitude, longitude }, index) =>
        latitude === null || longitude === null
          ? []
          : [
              {
                label: `Stop ${index + 1}: ${areaLabel}`,
                latitude,
                longitude,
                stopNumber: index + 1,
              },
            ],
      ),
    ],
    [origin, readStops, stops],
  );
}
