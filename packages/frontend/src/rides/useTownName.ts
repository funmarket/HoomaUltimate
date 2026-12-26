import { useCallback, useRef, useState } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { reverseLocation } from "../maps/location-api";

/** The town of a map point, for the public pickup area. Only the latest point is answered. */
export function useTownName() {
  const { transport } = useHoomaFrontend();
  const latest = useRef(0);
  const asked = useRef<GeographicCoordinates | null>(null);
  const [naming, setNaming] = useState(false);

  const cancel = useCallback(() => {
    latest.current += 1;
    asked.current = null;
    setNaming(false);
  }, []);

  const name = useCallback(
    async (point: GeographicCoordinates, onTown: (town: string) => void) => {
      // A tapped point is announced again with its address; its town is already being read.
      if (asked.current?.latitude === point.latitude && asked.current.longitude === point.longitude)
        return;
      asked.current = point;
      const turn = ++latest.current;
      setNaming(true);
      try {
        const found = await reverseLocation(transport, point);
        const town = found?.external?.address.locality;
        if (turn === latest.current && town) onTown(town);
      } catch {
        // No town name: the passenger types the area. The chosen point is already kept.
      } finally {
        if (turn === latest.current) setNaming(false);
      }
    },
    [transport],
  );

  return { naming, name, cancel };
}
