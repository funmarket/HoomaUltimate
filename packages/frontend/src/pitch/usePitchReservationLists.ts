import { useCallback, useEffect, useRef, useState } from "react";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;
type View = "awaiting" | "other";
const PAGE = 20;

interface Page {
  readonly items: readonly PitchBookingReadItem[];
  readonly next: string | null;
}
interface Loaded {
  readonly placeId: string;
  readonly awaiting: Page;
  readonly other: Page;
}

/**
 * The owner's reservation lists for the Reservations section: the awaiting queue (oldest first)
 * and every other reservation (newest first), each loaded one page at a time through the existing
 * Pitch reservation read. Lists belong to the venue that produced them and reload on a refresh.
 */
export function usePitchReservationLists(
  api: PitchApi,
  placeId: string,
  enabled: boolean,
  refreshEpoch: number,
  protectedError: ProtectedError,
) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<{
    readonly placeId: string;
    readonly message: string;
  } | null>(null);
  const [more, setMore] = useState<View | null>(null);
  const [moreFailed, setMoreFailed] = useState<{
    readonly placeId: string;
    readonly view: View;
    readonly message: string;
  } | null>(null);
  // Bumped whenever the refresh effect re-runs or unmounts (refresh, venue change). Every request
  // remembers the value it started under, so a response or failure from before the change is
  // dropped whatever its cursor was.
  const generation = useRef(0);
  // True from the moment a refresh starts until it settles: the list on screen is then obsolete,
  // so no page may be requested against it.
  const refreshing = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const started = generation.current;
    refreshing.current = true;
    setMore(null);
    setMoreFailed(null);
    void Promise.all([
      api.listPlaceBookings(placeId, { view: "awaiting", limit: PAGE }),
      api.listPlaceBookings(placeId, { view: "other", limit: PAGE }),
    ])
      .then(([awaiting, other]) => {
        if (generation.current !== started) return;
        setLoaded({
          placeId,
          awaiting: { items: awaiting.items, next: awaiting.nextCursor },
          other: { items: other.items, next: other.nextCursor },
        });
        setFailed(null);
      })
      .catch((reason: unknown) => {
        if (generation.current === started)
          setFailed({ placeId, message: protectedError(reason, "Unable to load Pitch bookings") });
      })
      .finally(() => {
        if (generation.current === started) refreshing.current = false;
      });
    return () => {
      generation.current += 1;
    };
  }, [api, enabled, placeId, protectedError, refreshEpoch]);

  const current = loaded?.placeId === placeId ? loaded : null;
  const loadMore = useCallback(
    async (view: View) => {
      const base = current?.[view];
      if (!current || !base?.next || more || refreshing.current) return;
      const started = generation.current;
      setMore(view);
      setMoreFailed(null);
      try {
        const page = await api.listPlaceBookings(placeId, {
          view,
          limit: PAGE,
          cursor: base.next,
        });
        if (generation.current !== started) return;
        setLoaded((previous) =>
          previous && previous.placeId === placeId && previous[view].next === base.next
            ? {
                ...previous,
                [view]: { items: [...previous[view].items, ...page.items], next: page.nextCursor },
              }
            : previous,
        );
      } catch (reason) {
        // The loaded reservations stay; only this page failed and can be retried.
        if (generation.current === started)
          setMoreFailed({
            placeId,
            view,
            message: protectedError(reason, "Unable to load more reservations"),
          });
      } finally {
        if (generation.current === started) setMore(null);
      }
    },
    [api, current, more, placeId, protectedError],
  );

  return {
    loaded: current !== null,
    error: failed?.placeId === placeId ? failed.message : "",
    awaiting: current?.awaiting.items ?? [],
    other: current?.other.items ?? [],
    awaitingHasMore: Boolean(current?.awaiting.next),
    otherHasMore: Boolean(current?.other.next),
    loadingMore: more,
    moreError: moreFailed?.placeId === placeId ? moreFailed : null,
    loadMore,
  };
}

export type PitchReservationLists = ReturnType<typeof usePitchReservationLists>;
