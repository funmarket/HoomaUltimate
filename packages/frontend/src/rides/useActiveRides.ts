import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { destinationLabel } from "./ride-view-model";

/** One live accepted Ride the signed-in member takes part in, as passenger or as selected driver. */
export interface ActiveRide {
  readonly requestId: string;
  readonly role: "PASSENGER" | "DRIVER";
  readonly destination: string;
  readonly departureAt: string;
  readonly href: string;
}

/**
 * The member's own live accepted Rides, read from the existing My Rides reads with `selection=active`
 * (owner Requests and the driver's own responses). The server scopes both to the signed-in actor, so a
 * rejected driver or an unrelated member never receives an entry. Failures keep the last known list:
 * this is a convenience entry point and the Ride pages remain the authority.
 */
export function useActiveRides(): {
  readonly rides: readonly ActiveRide[];
  readonly refresh: () => void;
} {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [rides, setRides] = useState<readonly ActiveRide[]>([]);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    try {
      const [mine, responses] = await Promise.all([
        api.getMyRides({ limit: 20, selection: "active" }),
        api.getMyRequestResponses({ limit: 20, selection: "active" }),
      ]);
      if (current !== generation.current) return;
      const passenger = mine.requests.items.map((request): ActiveRide => ({
        requestId: request.id,
        role: "PASSENGER",
        destination: destinationLabel(request.destination),
        departureAt: request.desiredDepartureAt,
        href: `/rides/requests/${encodeURIComponent(request.id)}`,
      }));
      const driver = responses.items.flatMap((response): ActiveRide[] =>
        response.detailHref
          ? [
              {
                requestId: response.request.id,
                role: "DRIVER",
                destination: destinationLabel(response.request.destination),
                departureAt: response.request.desiredDepartureAt,
                href: response.detailHref,
              },
            ]
          : [],
      );
      setRides(
        [...passenger, ...driver].sort(
          (left, right) => Date.parse(left.departureAt) - Date.parse(right.departureAt),
        ),
      );
    } catch {
      /* keep the last known list */
    }
  }, [api]);

  useEffect(() => {
    void load();
    const stop = startRideLifecycleRefresh(load);
    return () => {
      generation.current++;
      stop();
    };
  }, [load]);

  return { rides, refresh: () => void load() };
}
