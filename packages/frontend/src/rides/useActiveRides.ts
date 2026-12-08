import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { loadRideDiscoveryPages, startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { destinationLabel } from "./ride-view-model";

/** One live accepted Ride the signed-in member takes part in, as passenger or as selected driver. */
export interface ActiveRide {
  readonly requestId: string;
  readonly role: "PASSENGER" | "DRIVER";
  readonly destination: string;
  readonly departureAt: string;
  readonly href: string;
}

const PAGE_SIZE = 50;
/** Active Rides are few; the cap only bounds a runaway cursor (50 × 10 per role). */
const MAX_PAGES = 10;

/**
 * The member's own live accepted Rides, read from the existing My Rides reads with `selection=active`
 * through the canonical page loader, so no Ride beyond the first page is silently omitted. The server
 * scopes both reads to the signed-in actor: a rejected driver or unrelated member receives nothing.
 *
 * - An authorization failure (401/403) clears the list; other failures keep the last known one.
 * - Only the newest read may apply, and nothing applies after unmount or a transport change.
 * - `refresh` is stable and resolves true when the list was read, so callers can order dependent work.
 * - `poll: false` leaves refreshing to a page that already runs the Ride lifecycle refresh.
 */
export function useActiveRides(options: { readonly poll?: boolean } = {}): {
  readonly rides: readonly ActiveRide[];
  readonly refresh: () => Promise<boolean>;
} {
  const { poll = true } = options;
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [rides, setRides] = useState<readonly ActiveRide[]>([]);
  const generation = useRef(0);

  const refresh = useCallback(async (): Promise<boolean> => {
    const current = ++generation.current;
    try {
      const [mine, responses] = await Promise.all([
        loadRideDiscoveryPages(
          (cursor) =>
            api
              .getMyRides({
                limit: PAGE_SIZE,
                selection: "active",
                ...(cursor ? { requestCursor: cursor } : {}),
              })
              .then((page) => page.requests),
          MAX_PAGES,
        ),
        loadRideDiscoveryPages(
          (cursor) =>
            api.getMyRequestResponses({
              limit: PAGE_SIZE,
              selection: "active",
              ...(cursor ? { responseCursor: cursor } : {}),
            }),
          MAX_PAGES,
        ),
      ]);
      if (current !== generation.current) return false;
      const passenger = mine.items.map((request): ActiveRide => ({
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
      return true;
    } catch (reason) {
      if (current !== generation.current) return false;
      // A signed-out or changed account must not keep showing the previous member's Rides.
      if (reason instanceof HoomaApiError && (reason.status === 401 || reason.status === 403))
        setRides([]);
      return false;
    }
  }, [api]);

  useEffect(() => {
    setRides([]);
    void refresh();
    const stop = poll
      ? startRideLifecycleRefresh(async () => void (await refresh()))
      : () => undefined;
    return () => {
      generation.current++;
      stop();
    };
  }, [poll, refresh]);

  return { rides, refresh };
}
