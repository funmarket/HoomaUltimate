import { useEffect, useMemo, useState } from "react";
import type { PitchPublicCalendarMonth, PitchPublicCalendarSchedule } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { CalendarIcon, UsersIcon } from "../ui/HoomaIcons";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import { PitchPublicCalendarDaySchedule } from "./PitchPublicCalendarDaySchedule";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";

export function PitchPlaceAvailability({
  placeId,
  resources = [],
  timeZone = null,
}: {
  readonly placeId: string;
  readonly resources?: readonly { readonly resourceId: string; readonly name: string }[];
  readonly timeZone?: string | null;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const today = pitchCalendarToday(timeZone);
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [resourceId, setResourceId] = useState(resources[0]?.resourceId ?? "");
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
            placeId={placeId}
            schedule={visibleDayData}
            loading={loadingDay}
          />
        )}
      </section>
      <PitchAvailabilityWatchForm placeId={placeId} resources={resources} timeZone={timeZone} />
    </section>
  );
}
