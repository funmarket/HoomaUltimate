import { useEffect, useState } from "react";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;

/**
 * The exact number of reservations awaiting the owner's confirmation, from the Pitch-owned
 * summary read. The dashboard uses only this; it never loads reservation history. The count and
 * any error belong to the venue that produced them and are replaced by the next read.
 */
export function usePitchAwaitingCount(
  api: PitchApi,
  placeId: string,
  enabled: boolean,
  refreshEpoch: number,
  protectedError: ProtectedError,
) {
  const [read, setRead] = useState<{ readonly placeId: string; readonly count: number } | null>(
    null,
  );
  const [failed, setFailed] = useState<{
    readonly placeId: string;
    readonly message: string;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void api
      .countAwaitingBookings(placeId)
      .then((summary) => {
        if (!active) return;
        setRead({ placeId, count: summary.awaitingCount });
        setFailed(null);
      })
      .catch((reason: unknown) => {
        if (active)
          setFailed({ placeId, message: protectedError(reason, "Unable to load Pitch bookings") });
      });
    return () => {
      active = false;
    };
  }, [api, enabled, placeId, protectedError, refreshEpoch]);

  const current = read?.placeId === placeId ? read : null;
  return {
    loaded: current !== null,
    count: current?.count ?? 0,
    error: failed?.placeId === placeId ? failed.message : "",
  };
}

export type PitchAwaitingCount = ReturnType<typeof usePitchAwaitingCount>;
