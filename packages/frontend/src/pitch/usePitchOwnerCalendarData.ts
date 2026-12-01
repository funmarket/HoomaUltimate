import { useEffect, useState } from "react";
import type {
  PitchBookingReadItem,
  PitchOwnerCalendarDay,
  PitchOwnerCalendarMonth,
  PitchResourceSummary,
} from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;
type SetError = (message: string) => void;
type CalendarReadEpoch = { readonly current: number };

export function usePitchOwnerCalendarResources(
  api: PitchApi,
  placeId: string,
  protectedError: ProtectedError,
  setError: SetError,
) {
  const [resources, setResources] = useState<readonly PitchResourceSummary[]>([]);
  const [resourceId, setResourceId] = useState("");
  const [loadingResources, setLoadingResources] = useState(true);

  useEffect(() => {
    let current = true;
    setLoadingResources(true);
    void api
      .listResources(placeId)
      .then((items) => {
        if (!current) return;
        setResources(items);
        setResourceId((previous) =>
          items.some((item) => item.id === previous)
            ? previous
            : (items.find((item) => !item.archivedAt)?.id ?? items[0]?.id ?? ""),
        );
      })
      .catch((reason: unknown) => {
        if (current) setError(protectedError(reason, "Unable to load Pitch fields"));
      })
      .finally(() => {
        if (current) setLoadingResources(false);
      });
    return () => {
      current = false;
    };
  }, [api, placeId, protectedError, setError]);

  return { resources, resourceId, setResourceId, loadingResources };
}

export function usePitchOwnerCalendarMonth(
  api: PitchApi,
  placeId: string,
  resourceId: string,
  month: string,
  protectedError: ProtectedError,
  setError: SetError,
  readEpoch: CalendarReadEpoch,
) {
  const [monthData, setMonthData] = useState<PitchOwnerCalendarMonth | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);

  useEffect(() => {
    if (!resourceId) {
      setMonthData(null);
      return;
    }
    let current = true;
    const requestEpoch = readEpoch.current;
    setLoadingMonth(true);
    setMonthData(null);
    setError("");
    void api
      .getOwnerCalendarMonth(placeId, resourceId, month)
      .then((result) => {
        if (current && requestEpoch === readEpoch.current) setMonthData(result);
      })
      .catch((reason: unknown) => {
        if (current && requestEpoch === readEpoch.current) {
          setMonthData(null);
          setError(protectedError(reason, "Unable to load the Pitch calendar"));
        }
      })
      .finally(() => {
        if (current && requestEpoch === readEpoch.current) setLoadingMonth(false);
      });
    return () => {
      current = false;
    };
  }, [api, month, placeId, protectedError, resourceId, setError]);

  return { monthData, setMonthData, loadingMonth };
}

export function usePitchOwnerCalendarDay(
  api: PitchApi,
  placeId: string,
  resourceId: string,
  selectedDate: string,
  setExpandedBookingId: (id: string | null) => void,
  setBooking: (booking: PitchBookingReadItem | null) => void,
  protectedError: ProtectedError,
  setError: SetError,
  readEpoch: CalendarReadEpoch,
) {
  const [dayData, setDayData] = useState<PitchOwnerCalendarDay | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);

  useEffect(() => {
    if (!resourceId) return;
    let current = true;
    const requestEpoch = readEpoch.current;
    setLoadingDay(true);
    setDayData(null);
    setExpandedBookingId(null);
    setBooking(null);
    void api
      .getOwnerCalendarDay(placeId, resourceId, selectedDate)
      .then((result) => {
        if (current && requestEpoch === readEpoch.current) setDayData(result);
      })
      .catch((reason: unknown) => {
        if (current && requestEpoch === readEpoch.current) {
          setDayData(null);
          setError(protectedError(reason, "Unable to load this day's schedule"));
        }
      })
      .finally(() => {
        if (current && requestEpoch === readEpoch.current) setLoadingDay(false);
      });
    return () => {
      current = false;
    };
  }, [
    api,
    placeId,
    protectedError,
    resourceId,
    selectedDate,
    setBooking,
    setError,
    setExpandedBookingId,
  ]);

  return { dayData, setDayData, loadingDay };
}

export function usePitchOwnerCalendarBooking(
  api: PitchApi,
  expandedBookingId: string | null,
  setBooking: (booking: PitchBookingReadItem | null) => void,
  protectedError: ProtectedError,
  setError: SetError,
) {
  useEffect(() => {
    if (!expandedBookingId) {
      setBooking(null);
      return;
    }
    let current = true;
    setBooking(null);
    void api
      .getBooking(expandedBookingId)
      .then((result) => {
        if (current) setBooking(result);
      })
      .catch((reason: unknown) => {
        if (current) setError(protectedError(reason, "Unable to load reservation details"));
      });
    return () => {
      current = false;
    };
  }, [api, expandedBookingId, protectedError, setBooking, setError]);
}
