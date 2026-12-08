import { useCallback, useEffect, useRef, useState } from "react";
import type { PitchResourceSummary } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;

/**
 * The single owner of Manage Pitch's shared read state: the venue's field list and the
 * invalidation signals for the data that depends on it. Consumers read these instead of
 * fetching on their own, and each owner change reports through the narrowest invalidator:
 *
 * - fieldsChanged  (field/rate edit, archive): field list + calendar reads
 * - hoursChanged   (weekly hours): schedule cache + calendar reads
 * - blocksChanged  (phone reservation/block, removal): calendar reads only
 * - paymentConfirmed: booking list + calendar reads
 *
 * The calendar's month, day and booking-detail reads stay with the calendar; it re-reads them
 * when `calendarEpoch` advances.
 */
export function usePitchOwnerOperations(
  api: PitchApi,
  placeId: string,
  enabled: boolean,
  protectedError: ProtectedError,
) {
  const [loaded, setLoaded] = useState<{
    readonly placeId: string;
    readonly resources: readonly PitchResourceSummary[];
  } | null>(null);
  const [failed, setFailed] = useState<{
    readonly placeId: string;
    readonly message: string;
  } | null>(null);
  const [calendarEpoch, setCalendarEpoch] = useState(0);
  const [bookingsEpoch, setBookingsEpoch] = useState(0);
  const [scheduleVersion, setScheduleVersion] = useState(0);
  const latestRead = useRef(0);
  const currentPlace = useRef(placeId);
  currentPlace.current = placeId;

  // `advanceCalendarAfter` publishes the new field list and the calendar re-read in one batch,
  // so a field change reads the calendar once, against the settled field list.
  const reloadResources = useCallback(
    async (advanceCalendarAfter = false) => {
      const read = ++latestRead.current;
      const readPlace = placeId;
      const samePlace = () => readPlace === currentPlace.current;
      try {
        const resources = await api.listResources(readPlace);
        // A newer read, or another venue, supersedes this response.
        if (read === latestRead.current && samePlace()) {
          setLoaded({ placeId: readPlace, resources });
          setFailed(null);
        }
      } catch (reason) {
        if (read === latestRead.current && samePlace())
          setFailed({
            placeId: readPlace,
            message: protectedError(reason, "Unable to load Pitch fields"),
          });
      }
      if (advanceCalendarAfter && samePlace()) setCalendarEpoch((epoch) => epoch + 1);
    },
    [api, placeId, protectedError],
  );

  useEffect(() => {
    if (enabled) void reloadResources();
  }, [enabled, reloadResources]);

  const advanceCalendar = useCallback(() => setCalendarEpoch((epoch) => epoch + 1), []);
  const fieldsChanged = useCallback(() => reloadResources(true), [reloadResources]);
  const hoursChanged = useCallback(() => {
    setScheduleVersion((version) => version + 1);
    advanceCalendar();
  }, [advanceCalendar]);
  const paymentConfirmed = useCallback(() => {
    setBookingsEpoch((epoch) => epoch + 1);
    advanceCalendar();
  }, [advanceCalendar]);

  return {
    resources: loaded?.placeId === placeId ? loaded.resources : null,
    resourcesError: failed?.placeId === placeId ? failed.message : "",
    calendarEpoch,
    bookingsEpoch,
    scheduleVersion,
    fieldsChanged,
    hoursChanged,
    blocksChanged: advanceCalendar,
    paymentConfirmed,
  };
}
