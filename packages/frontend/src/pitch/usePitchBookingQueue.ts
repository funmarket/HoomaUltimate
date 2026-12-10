import { useEffect, useMemo, useState } from "react";
import type { PitchBookingReadItem, PitchBookingReadPage } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;

/**
 * The single read and classification of a venue's reservations for the owner. The dashboard's
 * Needs action summary and the reservation list both consume this, so the pending count is never
 * calculated twice. Pending means an ACTIVE reservation the venue has not yet confirmed.
 */
export function usePitchBookingQueue(
  api: PitchApi,
  placeId: string,
  enabled: boolean,
  refreshEpoch: number,
  protectedError: ProtectedError,
) {
  const [page, setPage] = useState<PitchBookingReadPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void api
      .listPlaceBookings(placeId, { limit: 50 })
      .then((result) => {
        if (active) setPage(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(protectedError(reason, "Unable to load Pitch bookings"));
      });
    return () => {
      active = false;
    };
  }, [api, enabled, placeId, protectedError, refreshEpoch]);

  const items = useMemo(() => {
    const all = page?.items ?? [];
    const pending: PitchBookingReadItem[] = all
      .filter((item) => item.status === "ACTIVE" && item.confirmedAt === null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const rest = all
      .filter((item) => !pending.includes(item))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return { pending, rest };
  }, [page]);

  return { loaded: page !== null, error, pending: items.pending, rest: items.rest };
}

export type PitchBookingQueue = ReturnType<typeof usePitchBookingQueue>;
