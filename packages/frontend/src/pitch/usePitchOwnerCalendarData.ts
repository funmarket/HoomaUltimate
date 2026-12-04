import { useCallback, useEffect, useState } from "react";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;
type SetError = (message: string) => void;

function useCalendarRead<T>(
  load: (() => Promise<T>) | null,
  readEpoch: number,
  protectedError: ProtectedError,
  setError: SetError,
  fallback: string,
  clearError = false,
) {
  const [read, setRead] = useState<{
    readonly load: () => Promise<T>;
    readonly epoch: number;
    readonly data: T | null;
  } | null>(null);

  useEffect(() => {
    if (!load) return;
    let current = true;
    if (clearError) setError("");
    void load().then(
      (data) => {
        if (current) setRead({ load, epoch: readEpoch, data });
      },
      (reason: unknown) => {
        if (!current) return;
        setRead({ load, epoch: readEpoch, data: null });
        setError(protectedError(reason, fallback));
      },
    );
    return () => {
      current = false;
    };
  }, [clearError, fallback, load, protectedError, readEpoch, setError]);

  const result = read?.load === load && read.epoch === readEpoch ? read : null;
  return { data: result?.data ?? null, loading: Boolean(load && !result) };
}

export function usePitchOwnerCalendarMonth(
  api: PitchApi,
  placeId: string,
  resourceId: string,
  month: string,
  protectedError: ProtectedError,
  setError: SetError,
  readEpoch: number,
) {
  const load = useCallback(
    () => api.getOwnerCalendarMonth(placeId, resourceId, month),
    [api, month, placeId, resourceId],
  );
  const { data: monthData, loading: loadingMonth } = useCalendarRead(
    resourceId ? load : null,
    readEpoch,
    protectedError,
    setError,
    "Unable to load the Pitch calendar",
    true,
  );
  return { monthData, loadingMonth };
}

export function usePitchOwnerCalendarDay(
  api: PitchApi,
  placeId: string,
  resourceId: string,
  selectedDate: string,
  protectedError: ProtectedError,
  setError: SetError,
  readEpoch: number,
) {
  const load = useCallback(
    () => api.getOwnerCalendarDay(placeId, resourceId, selectedDate),
    [api, placeId, resourceId, selectedDate],
  );
  const { data: dayData, loading: loadingDay } = useCalendarRead(
    resourceId ? load : null,
    readEpoch,
    protectedError,
    setError,
    "Unable to load this day's schedule",
  );
  return { dayData, loadingDay };
}

export function usePitchOwnerCalendarBooking(
  api: PitchApi,
  resourceId: string,
  expandedBookingId: string | null,
  readEpoch: number,
  protectedError: ProtectedError,
  setError: SetError,
) {
  const load = useCallback(
    () => api.getBooking(expandedBookingId ?? ""),
    [api, expandedBookingId, resourceId],
  );
  return useCalendarRead(
    resourceId && expandedBookingId ? load : null,
    readEpoch,
    protectedError,
    setError,
    "Unable to load reservation details",
  ).data;
}
