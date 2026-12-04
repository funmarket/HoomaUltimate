import { useEffect, useMemo, useState } from "react";
import type { PitchPublicAvailability, PitchPublicResource } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { CalendarIcon } from "../ui/HoomaIcons";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchPublicCalendarDaySchedule } from "./PitchPublicCalendarDaySchedule";
import { PitchRentalWeekPicker } from "./PitchRentalWeekPicker";
import { PitchReservationProgress } from "./PitchReservationProgress";
import { pitchCalendarToday } from "./pitch-calendar-time";

const setupMessages: Readonly<
  Record<NonNullable<PitchPublicAvailability["unavailableReason"]>, string>
> = {
  MISSING_LOCATION: "Venue country and time zone are not configured.",
  MISSING_OPENING_HOURS: "Weekly opening hours are not configured.",
  NO_COMPLETE_SLOT: "No full rental session fits the opening hours.",
  MISSING_PRICE: "Rental pricing is not configured.",
};

const NO_RESOURCES: readonly PitchPublicResource[] = [];

export function PitchPlaceAvailability({
  placeId,
  resources: inventory,
  timeZone = null,
  venueSetupComplete = Boolean(timeZone),
  venueName,
}: {
  readonly placeId: string;
  readonly resources?: readonly PitchPublicResource[];
  readonly timeZone?: string | null;
  readonly venueSetupComplete?: boolean;
  readonly venueName?: string;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const resources = inventory ?? NO_RESOURCES;
  const today = pitchCalendarToday(timeZone);
  const [open, setOpen] = useState(false);
  const [rangeStart, setFrom] = useState(today);
  const from = rangeStart < today ? today : rangeStart;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [requestedResourceId, setResourceId] = useState<string | null>(null);
  const selectedResource =
    resources.find((r) => r.resourceId === requestedResourceId) ??
    resources.find((r) => r.hasOpeningHours && r.hasPrice && r.hasCompleteSlot !== false) ??
    resources[0];
  const resourceId = selectedResource?.resourceId ?? "";
  const [revision, setRevision] = useState(0);
  const identity = JSON.stringify([
    placeId,
    resourceId,
    from,
    revision,
    timeZone,
    venueSetupComplete,
    selectedResource?.hasOpeningHours,
    selectedResource?.hasCompleteSlot,
    selectedResource?.hasPrice,
    selectedResource?.slotDurationMinutes,
  ]);
  const [read, setRead] = useState<{
    identity: string;
    data?: PitchPublicAvailability;
    error?: boolean;
  } | null>(null);
  const current = read?.identity === identity ? read : null;
  const data = current?.data;
  const date =
    selectedDate && selectedDate >= from
      ? selectedDate
      : (data?.days.find((day) => day.slots.length > 0)?.date ?? from);
  useEffect(() => {
    if (!open || !resourceId) return;
    let active = true;
    void api.getPublicAvailability(placeId, resourceId, from).then(
      (data) => {
        if (!active) return;
        setRead({ identity, data });
      },
      () => {
        if (active) setRead({ identity, error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [api, open, placeId, resourceId, from, identity]);
  const selectedDay = data?.days.find((d) => d.date === date);
  const watchable = resources.filter(
    (r) => venueSetupComplete && r.hasOpeningHours && r.hasPrice && r.hasCompleteSlot !== false,
  );
  return (
    <section className="panel pitch-place-availability" aria-label="Pitch reservations">
      <h2>
        <button
          type="button"
          className="hooma-outline-control pitch-booking-step__text-action"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setRevision((n) => n + 1);
          }}
        >
          <CalendarIcon />
          Book a pitch
        </button>
        {open ? <small>Step 1 of 3</small> : null}
      </h2>
      {open ? (
        <>
          <PitchReservationProgress step="Choose time" />
          {venueName || selectedResource ? (
            <div className="pitch-rental-context">
              {venueName ? <p className="pitch-rental-venue">{venueName}</p> : null}

              {resources.length > 1 ? (
                <label className="pitch-rental-context__field">
                  Select field
                  <select
                    aria-label="Select field"
                    value={resourceId}
                    onChange={(event) => {
                      setResourceId(event.currentTarget.value);
                      setRevision((n) => n + 1);
                    }}
                  >
                    {resources.map((r) => (
                      <option key={r.resourceId} value={r.resourceId}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : selectedResource ? (
                <strong>{selectedResource.name}</strong>
              ) : null}
              {data ? <p className="muted">{data.slotDurationMinutes}-minute slots</p> : null}
            </div>
          ) : null}
          {!inventory ? (
            <p>Field information is temporarily unavailable.</p>
          ) : !resources.length ? (
            <p>No rentable fields are currently available.</p>
          ) : null}
          {resourceId ? (
            <>
              <PitchRentalWeekPicker
                selectedDate={date}
                today={today}
                from={from}
                days={data?.days ?? []}
                onSelect={setSelectedDate}
                onRangeChange={(next) => {
                  setFrom(next);
                  setSelectedDate(null);
                  setRevision((n) => n + 1);
                }}
                onToday={() => {
                  const next = pitchCalendarToday(timeZone);
                  setFrom(next);
                  setSelectedDate(next);
                  setRevision((n) => n + 1);
                }}
              />
              {current?.error ? (
                <div role="alert">
                  <p>Unable to load availability.</p>
                  <button type="button" onClick={() => setRevision((n) => n + 1)}>
                    Retry
                  </button>
                </div>
              ) : !data ? (
                <p role="status">Loading availability…</p>
              ) : !data.bookable ? (
                <p role="status">
                  {data.unavailableReason
                    ? setupMessages[data.unavailableReason]
                    : "This field isn't open for online booking yet."}
                </p>
              ) : (
                <section className="pitch-customer-calendar__selected" aria-live="polite">
                  <h3 className="pitch-available-times">
                    <span className="pitch-slot-available" aria-hidden="true" />
                    Available times ·{" "}
                    {new Intl.DateTimeFormat(undefined, {
                      weekday: "long",
                      day: "numeric",
                      month: "short",
                      timeZone: "UTC",
                    }).format(new Date(`${date}T12:00:00Z`))}
                  </h3>
                  <PitchPublicCalendarDaySchedule
                    key={`${placeId}/${resourceId}/${date}`}
                    placeId={placeId}
                    day={selectedDay}
                    resourceId={resourceId}
                    resourceName={data.resourceName}
                    timeZone={data.timeZone}
                  />
                </section>
              )}
            </>
          ) : null}
          <PitchAvailabilityWatchForm placeId={placeId} resources={watchable} timeZone={timeZone} />
        </>
      ) : null}
    </section>
  );
}
