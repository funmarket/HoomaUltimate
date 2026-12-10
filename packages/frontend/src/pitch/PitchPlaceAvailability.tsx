import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { PitchPublicCalendarMonth, PitchPublicCalendarSchedule } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { CalendarIcon, UsersIcon } from "../ui/HoomaIcons";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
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
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";

const VENUE_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function PitchPlaceAvailability({
  placeId,
  placeName,
  placePhone,
  resources = [],
  timeZone = null,
}: {
  readonly placeId: string;
  readonly placeName: string;
  readonly placePhone?: string | null;
  readonly resources?: readonly { readonly resourceId: string; readonly name: string }[];
  readonly timeZone?: string | null;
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
  const [month, setMonth] = useState(() => pitchCalendarMonth(date));
  const [resourceId, setResourceId] = useState(
    resources.find((resource) => resource.resourceId === returnedResourceId)?.resourceId ??
      resources[0]?.resourceId ??
      "",
  );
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
      ]),
    extraIntentParams: () => ({ date }),
    loadStoredAttempts: false,
  });
  const { reservation } = reservationFlow;
  const [monthData, setMonthData] = useState<PitchPublicCalendarMonth | null>(null);
  const [dayData, setDayData] = useState<PitchPublicCalendarSchedule | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [monthError, setMonthError] = useState("");
  const [dayError, setDayError] = useState("");
  const visibleMonthData =
    monthData?.resourceId === resourceId && monthData.month === month ? monthData : null;
  const visibleDayData =
    dayData?.resourceId === resourceId && dayData.date === date ? dayData : null;

  useEffect(() => {
    if (!resources.some((resource) => resource.resourceId === resourceId)) {
      setResourceId(resources[0]?.resourceId ?? "");
    }
  }, [resourceId, resources]);

  useEffect(() => {
    setMonthError("");
    if (!resourceId) {
      setLoadingMonth(false);
      setMonthData(null);
      return;
    }
    let current = true;
    setLoadingMonth(true);
    void api
      .getPublicCalendarMonth(placeId, resourceId, month)
      .then((response) => {
        if (current) setMonthData(response);
      })
      .catch((reason) => {
        if (!current) return;
        setMonthData(null);
        setMonthError(reason instanceof Error ? reason.message : "Unable to load calendar");
      })
      .finally(() => {
        if (current) setLoadingMonth(false);
      });
    return () => {
      current = false;
    };
  }, [api, month, placeId, resourceId]);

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
        if (current)
          setDayError(reason instanceof Error ? reason.message : "Unable to load availability");
      })
      .finally(() => {
        if (current) setLoadingDay(false);
      });
    return () => {
      current = false;
    };
  }, [api, date, placeId, resourceId]);

  function selectDate(nextDate: string) {
    setDate(nextDate);
    setMonth(pitchCalendarMonth(nextDate));
  }

  function selectMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    setMonth(nextMonth);
    setDate(`${nextMonth}-01`);
  }

  return (
    <section
      className="pitch-place-availability"
      aria-labelledby="pitch-place-availability-heading"
    >
      <div className="pitch-place-availability__heading">
        <div>
          <h2 id="pitch-place-availability-heading">
            <UsersIcon size={22} />
            Reserve a Pitch
          </h2>
          <p className="muted">
            Choose your field and date. Availability and rates come from the current venue schedule.
          </p>
        </div>
      </div>
      {resources.length > 0 ? (
        <label className="pitch-owner-calendar__field">
          Select field
          <select
            aria-label="Select field"
            value={resourceId}
            disabled={resources.length === 1}
            onChange={(event) => setResourceId(event.currentTarget.value)}
          >
            {resources.map((resource) => (
              <option key={resource.resourceId} value={resource.resourceId}>
                {resource.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {resources.length === 0 ? (
        <p className="muted">No rentable fields are currently available.</p>
      ) : null}
      {resourceId ? (
        <PitchCalendarMonthGrid
          audience="CUSTOMER"
          month={month}
          monthData={visibleMonthData}
          selectedDate={date}
          today={today}
          loading={loadingMonth}
          onMonthChange={selectMonth}
          onToday={() => selectDate(pitchCalendarToday(timeZone))}
          onSelectDate={selectDate}
        />
      ) : null}
      {monthError ? (
        <p className="error" role="status">
          {monthError}
        </p>
      ) : null}
      <section className="pitch-customer-calendar__selected" aria-live="polite">
        <h3>
          <CalendarIcon size={20} />
          {new Intl.DateTimeFormat(undefined, {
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
      <PitchAvailabilityWatchForm placeId={placeId} resources={resources} timeZone={timeZone} />
      {reservation ? (
        <PitchReservationSheet
          target={reservation.target}
          quote={reservation.quote}
          placePhone={reservationFlow.placePhone}
          paymentMethod={reservationFlow.paymentMethod}
          onPaymentMethodChange={reservationFlow.setPaymentMethod}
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
