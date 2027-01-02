import { usePitchText } from "./use-pitch-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  PitchPublicCalendarDay,
  PitchPublicCalendarMonth,
  PitchPublicCalendarSchedule,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PITCH_DATE_STRIP_DAYS, PitchDateStrip } from "./PitchDateStrip";
import { PitchPublicCalendarDaySchedule } from "./PitchPublicCalendarDaySchedule";
import { PitchReservationSheet } from "./PitchReservationSheet";
import {
  pitchReservationTargetFromCalendarSlot,
  pitchReservationTargetKey,
} from "./pitch-reservation-target";
import { usePitchReservation } from "./usePitchReservation";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarDate,
} from "./pitch-calendar-time";

const VENUE_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function PitchPlaceAvailability({
  placeId,
  placeName,
  placePhone,
  resources = [],
  timeZone = null,
  requestedResourceId,
  onResourceChange,
  rateLabel,
}: {
  readonly placeId: string;
  readonly placeName: string;
  readonly placePhone?: string | null;
  readonly resources?: readonly { readonly resourceId: string; readonly name: string }[];
  readonly timeZone?: string | null;
  /** A field chosen elsewhere on the page (the field cards). */
  readonly requestedResourceId?: string;
  readonly onResourceChange?: (resourceId: string) => void;
  readonly rateLabel?: string;
}) {
  const { api: hoomaApi, transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams, setSearchParams] = useSearchParams();
  const today = pitchCalendarToday(timeZone);
  // A guest who signed in to reserve returns with the booking intent in the URL; restore that
  // field and date so the same time is on screen again.
  const returnedDate = searchParams.get("date");
  const returnedResourceId = searchParams.get("bookResource");
  const [date, setDate] = useState(
    returnedDate && VENUE_DATE.test(returnedDate) && returnedDate >= today ? returnedDate : today,
  );
  const [windowStart, setWindowStart] = useState(date);
  const { t, language } = usePitchText();
  const [resourceId, setResourceId] = useState(
    resources.find((resource) => resource.resourceId === requestedResourceId)?.resourceId ??
      resources.find((resource) => resource.resourceId === returnedResourceId)?.resourceId ??
      resources[0]?.resourceId ??
      "",
  );
  const lastReportedResource = useRef<string | null>(null);
  const reservationFlow = usePitchReservation({
    hoomaApi,
    api,
    protectedError,
    searchParams,
    setSearchParams,
    contextFor: (params) =>
      JSON.stringify([
        placeId,
        params.get("bookResource"),
        params.get("bookStartsAt"),
        params.get("bookPaymentMethod"),
        params.get("bookDuration"),
      ]),
    extraIntentParams: () => ({ date }),
    loadStoredAttempts: false,
  });
  const { reservation } = reservationFlow;
  const [monthData, setMonthData] = useState<readonly PitchPublicCalendarMonth[]>([]);
  const [dayData, setDayData] = useState<PitchPublicCalendarSchedule | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const [monthFailure, setMonthError] = useState<string | null>("");
  const monthError = monthFailure ?? t("calendarLoadError");
  const [dayFailure, setDayError] = useState<string | null>("");
  const dayError = dayFailure ?? t("availabilityLoadError");
  // The strip shows one week, which can straddle two months; both come from the public month read.
  const stripMonths = useMemo(
    () => [
      ...new Set([
        pitchCalendarMonth(windowStart),
        pitchCalendarMonth(shiftPitchCalendarDate(windowStart, PITCH_DATE_STRIP_DAYS - 1)),
      ]),
    ],
    [windowStart],
  );
  const stripDays = useMemo(() => {
    const days = new Map<string, PitchPublicCalendarDay>();
    for (const item of monthData) {
      if (item.resourceId !== resourceId) continue;
      for (const day of item.days) days.set(day.date, day);
    }
    return days;
  }, [monthData, resourceId]);
  const visibleDayData =
    dayData?.resourceId === resourceId && dayData.date === date ? dayData : null;

  useEffect(() => {
    if (requestedResourceId && resources.some((item) => item.resourceId === requestedResourceId)) {
      setResourceId(requestedResourceId);
    }
  }, [requestedResourceId, resources]);

  useEffect(() => {
    const requestedExists = resources.some(
      (resource) => resource.resourceId === requestedResourceId,
    );
    // Do not echo an obsolete selection while a card's requested field is being applied.
    if (requestedExists && requestedResourceId !== resourceId) return;
    if (resourceId && lastReportedResource.current !== resourceId) {
      lastReportedResource.current = resourceId;
      onResourceChange?.(resourceId);
    }
  }, [onResourceChange, requestedResourceId, resourceId, resources]);

  useEffect(() => {
    if (!resources.some((resource) => resource.resourceId === resourceId)) {
      setResourceId(resources[0]?.resourceId ?? "");
    }
  }, [resourceId, resources]);

  useEffect(() => {
    setMonthError("");
    if (!resourceId) {
      setMonthData([]);
      return;
    }
    let current = true;
    void Promise.all(
      stripMonths.map((item) => api.getPublicCalendarMonth(placeId, resourceId, item)),
    )
      .then((responses) => {
        if (current) setMonthData(responses);
      })
      .catch((reason) => {
        if (!current) return;
        setMonthData([]);
        setMonthError(reason instanceof Error ? reason.message : null);
      });
    return () => {
      current = false;
    };
  }, [api, placeId, resourceId, stripMonths]);

  useEffect(() => {
    setDayError("");
    if (!resourceId) {
      setLoadingDay(false);
      setDayData(null);
      return;
    }
    let current = true;
    setLoadingDay(true);
    setDayData(null);
    void api
      .getPublicCalendarDay(placeId, resourceId, date)
      .then((response) => {
        if (current) setDayData(response);
      })
      .catch((reason) => {
        if (current) setDayError(reason instanceof Error ? reason.message : null);
      })
      .finally(() => {
        if (current) setLoadingDay(false);
      });
    return () => {
      current = false;
    };
  }, [api, date, placeId, resourceId]);

  // Reopen a signed-in returning customer's exact still-available start once.
  const restoredIntent = useRef<string | null>(null);
  const returnedStart = searchParams.get("bookStartsAt");
  useEffect(() => {
    if (
      !returnedResourceId ||
      !returnedStart ||
      resourceId !== returnedResourceId ||
      !visibleDayData
    )
      return;
    const key = JSON.stringify([placeId, resourceId, returnedStart]);
    if (restoredIntent.current === key) return;
    const slot = visibleDayData.slots.find(
      (candidate) => candidate.status === "AVAILABLE" && candidate.startsAt === returnedStart,
    );
    if (!slot || slot.status !== "AVAILABLE") return;
    restoredIntent.current = key;
    if (reservation) return;
    const resource = resources.find((item) => item.resourceId === resourceId);
    if (!resource) return;
    void reservationFlow.open(
      pitchReservationTargetFromCalendarSlot(
        { placeId, placeName, ...(placePhone !== undefined ? { placePhone } : {}) },
        { resourceId, resourceName: resource.name },
        slot,
      ),
    );
  }, [
    returnedResourceId,
    returnedStart,
    resourceId,
    visibleDayData,
    placeId,
    placeName,
    placePhone,
    resources,
    reservation,
    reservationFlow,
  ]);

  function selectDate(nextDate: string) {
    setDate(nextDate);
    const windowEnd = shiftPitchCalendarDate(windowStart, PITCH_DATE_STRIP_DAYS - 1);
    if (nextDate < windowStart || nextDate > windowEnd) setWindowStart(nextDate);
  }

  return (
    <section
      id="pitch-book"
      className="pitch-sheet-fields pitch-place-availability"
      aria-label={t("reservePitch")}
    >
      <p className="pitch-noticebox">
        <span dir="auto">{placeName}</span>
        {rateLabel ? <strong>{rateLabel}</strong> : null}
      </p>
      {resources.length > 0 ? (
        <label className="pitch-label">
          {t("selectField")}
          <select
            aria-label={t("selectField")}
            value={resourceId}
            disabled={resources.length === 1}
            onChange={(event) => {
              const selected = event.currentTarget.value;
              setResourceId(selected);
              lastReportedResource.current = selected;
              onResourceChange?.(selected);
            }}
          >
            {resources.map((resource) => (
              <option key={resource.resourceId} value={resource.resourceId}>
                {resource.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {resources.length === 0 ? <p className="muted">{t("noRentable")}</p> : null}
      {resourceId ? (
        <PitchDateStrip
          windowStart={windowStart}
          today={today}
          selectedDate={date}
          days={stripDays}
          onSelect={selectDate}
          onToday={() => selectDate(pitchCalendarToday(timeZone))}
          onWindowChange={setWindowStart}
        />
      ) : null}
      {monthError ? (
        <p className="error" role="status">
          {monthError}
        </p>
      ) : null}
      <section className="pitch-sheet-fields" aria-live="polite">
        <h3>
          {new Intl.DateTimeFormat(language, {
            weekday: "long",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          }).format(new Date(`${date}T12:00:00.000Z`))}
        </h3>
        {dayError ? (
          <p className="error">{dayError}</p>
        ) : (
          <PitchPublicCalendarDaySchedule
            key={`${resourceId}:${date}`}
            schedule={visibleDayData}
            loading={loadingDay}
            onReserve={(slot) => {
              const resource = resources.find((item) => item.resourceId === resourceId);
              if (!resource) return;
              void reservationFlow.open(
                pitchReservationTargetFromCalendarSlot(
                  { placeId, placeName, ...(placePhone !== undefined ? { placePhone } : {}) },
                  { resourceId, resourceName: resource.name },
                  slot,
                ),
              );
            }}
          />
        )}
      </section>
      {returnedStart &&
      returnedResourceId === resourceId &&
      visibleDayData &&
      !visibleDayData.slots.some(
        (slot) => slot.status === "AVAILABLE" && slot.startsAt === returnedStart,
      ) ? (
        <p role="status" className="pitch-note">
          {t("slotNoLonger")}
        </p>
      ) : null}
      <PitchAvailabilityWatchForm placeId={placeId} resources={resources} timeZone={timeZone} />
      {reservation ? (
        <PitchReservationSheet
          target={reservation.target}
          quote={reservation.quote}
          placePhone={reservationFlow.placePhone}
          paymentMethod={reservationFlow.paymentMethod}
          onPaymentMethodChange={reservationFlow.setPaymentMethod}
          onDurationChange={reservationFlow.changeDuration}
          callbackPhone={reservationFlow.callbackPhone}
          onCallbackPhoneChange={reservationFlow.setCallbackPhone}
          noShowWarning={reservationFlow.noShowWarning}
          onConfirm={(method) => void reservationFlow.confirm(method)}
          onClose={reservationFlow.close}
          confirming={
            reservation.quote !== null &&
            reservationFlow.pendingSlot === pitchReservationTargetKey(reservation.target)
          }
          error={reservationFlow.error}
          notice={reservationFlow.notice}
        />
      ) : null}
    </section>
  );
}
