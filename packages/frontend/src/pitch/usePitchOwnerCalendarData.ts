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
const NO_RESOURCES: readonly PitchResourceSummary[] = [];

/**
 * Field selection over the venue's shared field list (owned by usePitchOwnerOperations).
 * The list is never fetched here. The effective field is derived: a remembered choice that is
 * not in the current list (a field that disappeared, or the previous venue's field while the
 * new venue's list is still loading) is never used, so no read can combine a venue with a
 * foreign field. `allFields` selects the all-fields day view, which reads no single field.
 */
export function usePitchOwnerCalendarResources(
  sharedResources: readonly PitchResourceSummary[] | null,
  placeId: string,
) {
  const resources = sharedResources ?? NO_RESOURCES;
  const [chosenId, setResourceId] = useState("");
  // The All-fields choice belongs to the venue it was made in.
  const [allChoice, setAllChoice] = useState<string | null>(null);
  const firstActiveId = resources.find((item) => !item.archivedAt)?.id;
  // All fields only means something while the venue has two or more active fields; otherwise
  // the single-field view (the default) is shown.
  const activeCount = resources.filter((item) => !item.archivedAt).length;
  const allFields = allChoice === placeId && activeCount > 1;
  // In All fields the field that block entry uses is always an active one: the owner's choice
  // when it is active, otherwise the first active field.
  const chosenActiveId = resources.find((item) => item.id === chosenId && !item.archivedAt)?.id;
  const resourceId =
    allFields && firstActiveId
      ? (chosenActiveId ?? firstActiveId)
      : resources.some((item) => item.id === chosenId)
        ? chosenId
        : (firstActiveId ?? resources[0]?.id ?? "");

  return {
    resources,
    resourceId,
    setResourceId,
    allFields,
    setAllFields: (all: boolean) => setAllChoice(all ? placeId : null),
    loadingResources: sharedResources === null,
  };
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
  const [monthData, setMonthData] = useState<PitchOwnerCalendarMonth | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);

  useEffect(() => {
    if (!resourceId) {
      setMonthData(null);
      setLoadingMonth(false);
      setError("");
      return;
    }
    let current = true;
    setLoadingMonth(true);
    setMonthData(null);
    setError("");
    void api
      .getOwnerCalendarMonth(placeId, resourceId, month)
      .then((result) => {
        if (current) setMonthData(result);
      })
      .catch((reason: unknown) => {
        if (current) {
          setMonthData(null);
          setError(protectedError(reason, "Unable to load the Pitch calendar"));
        }
      })
      .finally(() => {
        if (current) setLoadingMonth(false);
      });
    return () => {
      current = false;
    };
  }, [api, month, placeId, protectedError, readEpoch, resourceId, setError]);

  return { monthData, setMonthData, loadingMonth };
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
  const [dayData, setDayData] = useState<PitchOwnerCalendarDay | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);

  useEffect(() => {
    if (!resourceId) {
      setDayData(null);
      setLoadingDay(false);
      return;
    }
    let current = true;
    setLoadingDay(true);
    setDayData(null);
    void api
      .getOwnerCalendarDay(placeId, resourceId, selectedDate)
      .then((result) => {
        if (current) setDayData(result);
      })
      .catch((reason: unknown) => {
        if (current) {
          setDayData(null);
          setError(protectedError(reason, "Unable to load this day's schedule"));
        }
      })
      .finally(() => {
        if (current) setLoadingDay(false);
      });
    return () => {
      current = false;
    };
  }, [api, placeId, protectedError, readEpoch, resourceId, selectedDate, setError]);

  return { dayData, setDayData, loadingDay };
}

export function usePitchOwnerCalendarBooking(
  api: PitchApi,
  expandedBookingId: string | null,
  readEpoch: number,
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
  }, [api, expandedBookingId, protectedError, readEpoch, setBooking, setError]);
}
