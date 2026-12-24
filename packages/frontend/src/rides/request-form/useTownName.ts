import { useCallback, useRef, useState } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../../context";
import { reverseLocation } from "../../maps/location-api";

/** The town of a map point, for the public pickup area. Only the latest point is answered. */
export function useTownName() {
  const { transport } = useHoomaFrontend();
  const latest = useRef(0);
  const [naming, setNaming] = useState(false);

  const cancel = useCallback(() => {
    latest.current += 1;
    setNaming(false);
  }, []);

  const name = useCallback(
    async (point: GeographicCoordinates, onTown: (town: string) => void) => {
      const asked = ++latest.current;
      setNaming(true);
      try {
        const found = await reverseLocation(transport, point);
        const town = found?.external?.address.locality;
        if (asked === latest.current && town) onTown(town);
      } catch {
        // No town name: the passenger types the area. The chosen point is already kept.
      } finally {
        if (asked === latest.current) setNaming(false);
      }
    },
    [transport],
  );

  return { naming, name, cancel };
}
