import { useEffect, useMemo, useState } from "react";
import type {
  PitchBookingReadItem,
  PitchOwnerCalendarDay,
  PitchOwnerCalendarMonth,
  PitchOwnerCalendarSlot,
  PitchResourceSummary,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import { PitchDaySchedule } from "./PitchDaySchedule";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";

type Props = { readonly placeId: string; readonly venueTimeZone: string | null };

export function PitchOwnerCalendar({ placeId, venueTimeZone }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const today = useMemo(() => pitchCalendarToday(venueTimeZone), [venueTimeZone]);
  const [resources, setResources] = useState<readonly PitchResourceSummary[]>([]);
  const [resourceId, setResourceId] = useState("");
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [monthData, setMonthData] = useState<PitchOwnerCalendarMonth | null>(null);
  const [dayData, setDayData] = useState<PitchOwnerCalendarDay | null>(null);
  const [booking, setBooking] = useState<PitchBookingReadItem | null>(null);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [loadingResources, setLoadingResources] = useState(true);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [loadingDay, setLoadingDay] = useState(false);
  const [error, setError] = useState("");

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
  }, [api, placeId, protectedError]);

  useEffect(() => {
    if (!resourceId) {
      setMonthData(null);
      setDayData(null);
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
  }, [api, month, placeId, protectedError, resourceId]);

  useEffect(() => {
    if (!resourceId) return;
    let current = true;
    setLoadingDay(true);
    setDayData(null);
    setExpandedBookingId(null);
    setBooking(null);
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
  }, [api, placeId, protectedError, resourceId, selectedDate]);

  useEffect(() => {
    if (!expandedBookingId) return;
    let current = true;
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
  }, [api, expandedBookingId, protectedError]);

  const selectedResource = resources.find((item) => item.id === resourceId) ?? null;

  function changeMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    setMonth(nextMonth);
    setSelectedDate(`${nextMonth}-01`);
  }

  function goToday() {
    setMonth(pitchCalendarMonth(today));
    setSelectedDate(today);
  }

  function toggleBooking(slot: PitchOwnerCalendarSlot) {
    if (!("bookingId" in slot)) return;
    const next = expandedBookingId === slot.bookingId ? null : slot.bookingId;
    setExpandedBookingId(next);
    setBooking(null);
  }

  async function refreshBookingState() {
    if (!resourceId) return;
    const [day, updatedBooking] = await Promise.all([
      api.getOwnerCalendarDay(placeId, resourceId, selectedDate),
      expandedBookingId ? api.getBooking(expandedBookingId) : Promise.resolve(null),
    ]);
    setDayData(day);
    setBooking(updatedBooking);
  }

  return (
    <section className="panel pitch-owner-calendar" aria-labelledby="pitch-owner-calendar-title">
      <div className="pitch-owner-calendar__heading">
        <div>
          <p className="eyebrow">PITCH OPERATIONS</p>
          <h3 id="pitch-owner-calendar-title">Field calendar</h3>
        </div>
        {loadingResources ? <span role="status">Loading fields…</span> : null}
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {resources.length ? (
        <>
          <label className="pitch-owner-calendar__field">
            Field
            <select
              value={resourceId}
              onChange={(event) => {
                setResourceId(event.currentTarget.value);
                setExpandedBookingId(null);
                setBooking(null);
              }}
              aria-label="Calendar field"
            >
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                  {resource.archivedAt ? " · archived" : ""}
                </option>
              ))}
            </select>
          </label>
          {selectedResource ? (
            <PitchCalendarMonthGrid
              month={month}
              monthData={monthData}
              selectedDate={selectedDate}
              today={today}
              loading={loadingMonth}
              onMonthChange={changeMonth}
              onToday={goToday}
              onSelectDate={setSelectedDate}
            />
          ) : null}
          {monthData?.unavailableReason ? (
            <p className="pitch-owner-calendar__notice" role="status">
              {monthData.unavailableReason === "RESOURCE_ARCHIVED"
                ? "This field is archived and cannot accept new bookings."
                : monthData.unavailableReason === "PITCH_NOT_APPROVED"
                  ? "This Pitch is not currently approved for bookings."
                  : "Booking setup is incomplete. Confirm the venue time zone and field pricing."}
            </p>
          ) : null}
          {!venueTimeZone ? (
            <p className="pitch-owner-calendar__notice">
              Venue time zone is not configured; event times are shown in UTC.
            </p>
          ) : null}
          <PitchDaySchedule
            date={selectedDate}
            data={dayData}
            loading={loadingDay}
            expandedBookingId={expandedBookingId}
            booking={booking}
            onToggleBooking={toggleBooking}
            onPaymentConfirmed={() => {
              void refreshBookingState().catch((reason: unknown) => {
                setError(protectedError(reason, "Unable to refresh this reservation"));
              });
            }}
          />
        </>
      ) : !loadingResources ? (
        <p className="muted">Add a rentable field to create its calendar.</p>
      ) : null}
    </section>
  );
}
