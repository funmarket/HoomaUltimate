import { useEffect, useMemo, useState } from "react";
import type {
  PitchPublicCalendarMonth,
  PitchPublicCalendarSchedule,
  PitchPublicResource,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import { PitchPublicCalendarDaySchedule } from "./PitchPublicCalendarDaySchedule";
import { PitchRentalWeekPicker } from "./PitchRentalWeekPicker";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";

const NO_RESOURCES: readonly PitchPublicResource[] = [];

function missingSetup(resource: PitchPublicResource, venueSetupComplete: boolean) {
  if (!venueSetupComplete) return "The venue’s country or time zone has not been set.";
  if (!resource.hasOpeningHours) return "Weekly opening hours have not been set.";
  if (!resource.hasPrice) return "Field pricing has not been set.";
  return null;
}

export function PitchPlaceAvailability({
  placeId,
  resources: inventory,
  timeZone = null,
  venueSetupComplete = Boolean(timeZone),
}: {
  readonly placeId: string;
  readonly resources?: readonly PitchPublicResource[];
  readonly timeZone?: string | null;
  readonly venueSetupComplete?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const resources = inventory ?? NO_RESOURCES;
  const today = pitchCalendarToday(timeZone);
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [requestedResourceId, setResourceId] = useState<string | null>(null);
  const selectedResource =
    resources.find((resource) => resource.resourceId === requestedResourceId) ??
    resources.find((resource) => !missingSetup(resource, venueSetupComplete)) ??
    resources[0];
  const resourceId = selectedResource?.resourceId ?? "";
  const setupMessage = selectedResource ? missingSetup(selectedResource, venueSetupComplete) : null;
  const readyResourceId = setupMessage ? "" : resourceId;
  const [monthData, setMonthData] = useState<PitchPublicCalendarMonth | null>(null);
  const [dayData, setDayData] = useState<PitchPublicCalendarSchedule | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [monthError, setMonthError] = useState("");
  const [dayError, setDayError] = useState("");
  const visibleMonthData =
    monthData?.resourceId === readyResourceId && monthData.month === month ? monthData : null;
  const visibleDayData =
    dayData?.resourceId === readyResourceId && dayData.date === date ? dayData : null;

  useEffect(() => {
    setMonthError("");
    if (!readyResourceId) {
      setLoadingMonth(false);
      setMonthData(null);
      return;
    }
    let current = true;
    setLoadingMonth(true);
    void api
      .getPublicCalendarMonth(placeId, readyResourceId, month)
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
  }, [api, month, placeId, readyResourceId]);

  useEffect(() => {
    setDayError("");
    if (!readyResourceId) {
      setLoadingDay(false);
      setDayData(null);
      return;
    }
    let current = true;
    setLoadingDay(true);
    setDayData(null);
    void api
      .getPublicCalendarDay(placeId, readyResourceId, date)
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
  }, [api, date, placeId, readyResourceId]);

  function selectDate(nextDate: string) {
    setDate(nextDate);
    setMonth(pitchCalendarMonth(nextDate));
  }

  function selectMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    setMonth(nextMonth);
    setDate(`${nextMonth}-01`);
  }

  const watchableResources = resources.filter(
    (resource) => !missingSetup(resource, venueSetupComplete),
  );
  return (
    <section
      className="panel pitch-place-availability"
      aria-labelledby="pitch-place-availability-heading"
    >
      <div className="pitch-place-availability__heading">
        <div>
          <p className="pitch-detail-hero__eyebrow">PITCH · FIELD RESERVATIONS</p>
          <h2 id="pitch-place-availability-heading">Book your pitch</h2>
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
      {!inventory ? (
        <p className="muted">Field information is temporarily unavailable.</p>
      ) : resources.length === 0 ? (
        <p className="muted">No rentable fields are currently available.</p>
      ) : setupMessage ? (
        <p className="muted" role="status">
          Booking not set up yet. {setupMessage}
        </p>
      ) : null}
      {readyResourceId ? (
        <>
          <PitchRentalWeekPicker
            selectedDate={date}
            today={today}
            onSelect={selectDate}
            onToday={() => selectDate(pitchCalendarToday(timeZone))}
          />
          <details className="pitch-rental-month">
            <summary>Choose from month calendar</summary>
            <PitchCalendarMonthGrid
              audience="CUSTOMER"
              month={month}
              monthData={visibleMonthData}
              selectedDate={date}
              today={today}
              loading={loadingMonth}
              onMonthChange={selectMonth}
              onSelectDate={selectDate}
            />
          </details>
          {monthError ? (
            <p className="error" role="status">
              {monthError}
            </p>
          ) : null}
          <section className="pitch-customer-calendar__selected" aria-live="polite">
            <h3>
              {new Intl.DateTimeFormat(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              }).format(new Date(`${date}T12:00:00.000Z`))}
            </h3>
            {dayError ? (
              <p className="error" role="alert">
                {dayError}
              </p>
            ) : (
              <PitchPublicCalendarDaySchedule
                key={`${placeId}/${readyResourceId}/${date}`}
                placeId={placeId}
                schedule={visibleDayData}
                loading={loadingDay}
              />
            )}
          </section>
        </>
      ) : null}
      <PitchAvailabilityWatchForm
        placeId={placeId}
        resources={watchableResources}
        timeZone={timeZone}
      />
    </section>
  );
}
