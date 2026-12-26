import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { useIdentityScope } from "../identity-scope";
import { createRideApi } from "./api";
import { loadRideDiscoveryPages, startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { destinationLabel, teamsLabel } from "./ride-view-model";

/** One live accepted Ride the signed-in member takes part in, as passenger or as selected driver. */
export interface ActiveRide {
  readonly requestId: string;
  readonly role: "PASSENGER" | "DRIVER";
  /** The coarse public pickup area, never the private point. */
  readonly origin: string;
  readonly destination: string;
  readonly departureAt: string;
  readonly passengerCount: number;
  /** "A vs B" when the passenger named the match of a stadium ride. */
  readonly match?: string;
  readonly href: string;
}

const NO_RIDES: readonly ActiveRide[] = [];
const byDeparture = (rides: readonly ActiveRide[]): readonly ActiveRide[] =>
  [...rides].sort((left, right) => Date.parse(left.departureAt) - Date.parse(right.departureAt));
const PAGE_SIZE = 50;
/** Active Rides are few; the cap only bounds a runaway cursor (50 × 10 per role). */
const MAX_PAGES = 10;

/**
 * The member's own live accepted Rides, read from the existing My Rides reads with `selection=active`
 * through the canonical page loader, so no Ride beyond the first page is silently omitted. The server
 * scopes both reads to the signed-in actor: a rejected driver or unrelated member receives nothing.
 *
 * - The list belongs to the canonical account that read it: when the account changes or signs out the
 *   previous member's Rides are discarded in the same render (never exposed to the new identity),
 *   in-flight reads are invalidated, and nothing is read while signed out.
 * - An authorization failure (401/403) clears the list; other failures keep the last known one.
 * - A signed-out identity has no Rides to read, so `refresh` settles true without a request.
 * - `truncated` is true when the page-depth safety cap stopped the read, so counts must show "N+".
 * - Only the newest read may apply, and nothing applies after unmount or a transport change.
 * - `refresh` is stable and resolves true when the list was read, so callers can order dependent work.
 * - `poll: false` leaves refreshing to a page that already runs the Ride lifecycle refresh.
 */
export function useActiveRides(options: { readonly poll?: boolean } = {}): {
  readonly rides: readonly ActiveRide[];
  readonly truncated: boolean;
  /** "ready" once this account's list was read; "error" when it never could be. */
  readonly status: "loading" | "ready" | "error";
  readonly refresh: () => Promise<boolean>;
  /** Adds the Ride the member has just accepted, until the next authoritative read replaces the list. */
  readonly adopt: (ride: ActiveRide) => void;
} {
  const { poll = true } = options;
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const scope = useIdentityScope();
  const [read, setRead] = useState<{
    readonly scope: string | null | undefined;
    readonly rides: readonly ActiveRide[];
    readonly truncated: boolean;
    readonly status: "loading" | "ready" | "error";
  }>({ scope, rides: [], truncated: false, status: "loading" });
  const generation = useRef(0);
  const signedOut = scope === null;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const settle = useCallback(
    (rides: readonly ActiveRide[], truncated: boolean) =>
      setRead({ scope, rides, truncated, status: "ready" }),
    [scope],
  );

  const refresh = useCallback(async (): Promise<boolean> => {
    const current = ++generation.current;
    if (signedOut) return true;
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
        origin: request.pickupAreaLabel,
        destination: destinationLabel(request.destination),
        departureAt: request.desiredDepartureAt,
        passengerCount: request.passengerCount,
        ...(request.teams ? { match: teamsLabel(request.teams) } : {}),
        href: `/rides/requests/${encodeURIComponent(request.id)}`,
      }));
      const driver = responses.items.flatMap((response): ActiveRide[] =>
        response.detailHref
          ? [
              {
                requestId: response.request.id,
                role: "DRIVER",
                origin: response.request.pickupAreaLabel,
                destination: destinationLabel(response.request.destination),
                departureAt: response.request.desiredDepartureAt,
                passengerCount: response.request.passengerCount,
                ...(response.request.teams ? { match: teamsLabel(response.request.teams) } : {}),
                href: response.detailHref,
              },
            ]
          : [],
      );
      settle(
        byDeparture([...passenger, ...driver]),
        mine.nextCursor !== null || responses.nextCursor !== null,
      );
      return true;
    } catch (reason) {
      if (current !== generation.current) return false;
      // A signed-out or changed account must not keep showing the previous member's Rides.
      if (reason instanceof HoomaApiError && (reason.status === 401 || reason.status === 403))
        settle([], false);
      else
        setRead((previous) =>
          previous.scope === scope && previous.status === "ready"
            ? previous
            : { scope, rides: [], truncated: false, status: "error" },
        );
      return false;
    }
  }, [api, scope, settle, signedOut]);

  const adopt = useCallback(
    (ride: ActiveRide) => {
      // An accept confirmed for a previous identity must not touch the current one.
      if (signedOut || scope !== currentScope.current) return;
      // A read that began before this accept may predate it and must not erase the entry.
      generation.current++;
      setRead((previous) => {
        const rides = previous.scope === scope ? previous.rides : NO_RIDES;
        if (rides.some((known) => known.role === ride.role && known.requestId === ride.requestId))
          return previous.scope === scope
            ? previous
            : { scope, rides, truncated: false, status: "ready" };
        return {
          scope,
          rides: byDeparture([...rides, ride]),
          truncated: previous.scope === scope && previous.truncated,
          status: "ready",
        };
      });
    },
    [scope, signedOut],
  );

  useEffect(() => {
    setRead({ scope, rides: [], truncated: false, status: "loading" });
    void refresh();
    const stop = poll
      ? startRideLifecycleRefresh(async () => void (await refresh()))
      : () => undefined;
    return () => {
      generation.current++;
      stop();
    };
  }, [poll, refresh, scope]);

  // A read belongs to the account that made it; a different (or signed-out) identity sees nothing of it.
  const current = read.scope === scope && !signedOut;
  return {
    rides: current ? read.rides : NO_RIDES,
    truncated: current && read.truncated,
    status: signedOut ? "ready" : current ? read.status : "loading",
    refresh,
    adopt,
  };
}
