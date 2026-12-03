import { useEffect, useMemo, useState } from "react";
import type {
  PitchAvailabilitySearchResult,
  PitchPublicCalendarMonth,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchAvailabilityResults } from "./PitchAvailabilityResults";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";
import { pitchCalendarBookingPath } from "./pitch-calendar-booking-path";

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
  const [result, setResult] = useState<PitchAvailabilitySearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!resources.some((resource) => resource.resourceId === resourceId)) {
      setResourceId(resources[0]?.resourceId ?? "");
    }
  }, [resourceId, resources]);

  useEffect(() => {
    if (!resourceId) {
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
        if (current) setError(reason instanceof Error ? reason.message : "Unable to load calendar");
      })
      .finally(() => {
        if (current) setLoadingMonth(false);
      });
    return () => {
      current = false;
    };
  }, [api, month, placeId, resourceId]);

  useEffect(() => {
    if (!resourceId) {
      setResult(null);
      return;
    }
    let current = true;
    setLoading(true);
    setError("");
    setResult(null);
    void api
      .searchAvailability({ placeId, date, limit: 100 })
      .then((response) => {
        if (current)
          setResult({
            ...response,
            items: response.items.filter((slot) => slot.resourceId === resourceId),
          });
      })
      .catch((reason) => {
        if (current)
          setError(reason instanceof Error ? reason.message : "Unable to load availability");
      })
      .finally(() => {
        if (current) setLoading(false);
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
      {resources.length === 0 ? (
        <p className="muted">No rentable fields are currently available.</p>
      ) : null}
      {resourceId ? (
        <PitchCalendarMonthGrid
          audience="CUSTOMER"
          month={month}
          monthData={monthData}
          selectedDate={date}
          today={today}
          loading={loadingMonth}
          onMonthChange={selectMonth}
          onToday={() => selectDate(today)}
          onSelectDate={selectDate}
        />
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <section className="pitch-customer-calendar__selected" aria-live="polite">
        <h3>
          {new Intl.DateTimeFormat(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          }).format(new Date(`${date}T12:00:00.000Z`))}
        </h3>
        {loading ? <p className="status">Checking field availability…</p> : null}
        {result && !loading && !error ? (
          <PitchAvailabilityResults
            slots={result.items}
            bookingHref={(slot) => pitchCalendarBookingPath(slot, date)}
            emptyMessage="No available times for this field on this date. Choose another day or field."
          />
        ) : null}
      </section>
      <PitchAvailabilityWatchForm placeId={placeId} resources={resources} timeZone={timeZone} />
    </section>
  );
}
