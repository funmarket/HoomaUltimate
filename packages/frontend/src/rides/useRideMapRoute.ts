import { useCallback, useState } from "react";
import type { DrivingRoute } from "@hooma/contracts/geolocation";

type Source = "planned" | "destination";
type Geometry = DrivingRoute["geometry"];

/** The route drawn on a Ride's one map: the latest calculated, until its own control drops it. */
export function useRideMapRoute() {
  const [drawn, setDrawn] = useState<readonly { source: Source; geometry: Geometry }[]>([]);
  const show = useCallback((source: Source, geometry: Geometry | null) => {
    setDrawn((list) => [
      ...list.filter((one) => one.source !== source),
      ...(geometry ? [{ source, geometry }] : []),
    ]);
  }, []);
  const showPlanned = useCallback((geometry: Geometry | null) => show("planned", geometry), [show]);
  const showDestination = useCallback(
    (geometry: Geometry | null) => show("destination", geometry),
    [show],
  );
  return { geometry: drawn.at(-1)?.geometry, showPlanned, showDestination };
}
