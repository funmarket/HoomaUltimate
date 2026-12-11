import { useEffect, useMemo, useState } from "react";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;

/** Pages followed per read: 10 x 50 = 500 reservations before the list reports itself incomplete. */
const MAX_PAGES = 10;

/**
 * The single read and classification of a venue's reservations for the owner. The dashboard's
 * Needs action summary and the reservation list both consume this, so the pending count is never
 * calculated twice. Pending means an ACTIVE reservation the venue has not yet confirmed.
 *
 * The existing reservation endpoint is cursor-paged with no total, so every page is followed
 * (bounded by MAX_PAGES). `complete` is false when the bound was reached with more pages left; the
 * count is then a lower bound and must be presented as such. Data and errors are tied to the venue
 * that produced them and cleared by the next successful read.
 */
export function usePitchBookingQueue(
  api: PitchApi,
  placeId: string,
  enabled: boolean,
  refreshEpoch: number,
  protectedError: ProtectedError,
) {
  const [read, setRead] = useState<{
    readonly placeId: string;
    readonly items: readonly PitchBookingReadItem[];
    readonly complete: boolean;
  } | null>(null);
  const [failed, setFailed] = useState<{
    readonly placeId: string;
    readonly message: string;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      try {
        const items: PitchBookingReadItem[] = [];
        let cursor: string | undefined;
        let complete = false;
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const result = await api.listPlaceBookings(placeId, { limit: 50, cursor });
          if (!active) return;
          items.push(...result.items);
          if (!result.nextCursor) {
            complete = true;
            break;
          }
          cursor = result.nextCursor;
        }
        setRead({ placeId, items, complete });
        setFailed(null);
      } catch (reason) {
        if (active)
          setFailed({ placeId, message: protectedError(reason, "Unable to load Pitch bookings") });
      }
    })();
    return () => {
      active = false;
    };
  }, [api, enabled, placeId, protectedError, refreshEpoch]);

  const current = read?.placeId === placeId ? read : null;
  const items = useMemo(() => {
    const all = current?.items ?? [];
    const pending = all
      .filter((item) => item.status === "ACTIVE" && item.confirmedAt === null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const rest = all
      .filter((item) => !pending.includes(item))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return { pending, rest };
  }, [current]);

  return {
    loaded: current !== null,
    complete: current?.complete ?? false,
    error: failed?.placeId === placeId ? failed.message : "",
    pending: items.pending,
    rest: items.rest,
  };
}

export type PitchBookingQueue = ReturnType<typeof usePitchBookingQueue>;
