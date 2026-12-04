import { useEffect, useMemo, useState } from "react";
import type { PitchPublicAvailability, PitchPublicResource } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";
import { PitchPublicCalendarDaySchedule } from "./PitchPublicCalendarDaySchedule";
import { PitchRentalWeekPicker } from "./PitchRentalWeekPicker";
import { pitchCalendarToday } from "./pitch-calendar-time";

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
  const [from, setFrom] = useState(today);
  const [date, setDate] = useState(today);
  const [requestedResourceId, setResourceId] = useState<string | null>(null);
  const selectedResource =
    resources.find((r) => r.resourceId === requestedResourceId) ??
    resources.find((r) => r.hasOpeningHours && r.hasPrice && r.hasCompleteSlot !== false) ??
    resources[0];
  const resourceId = selectedResource?.resourceId ?? "";
  const [revision, setRevision] = useState(0);
  const identity = `${placeId}/${resourceId}/${from}/${revision}`;
  const [read, setRead] = useState<{
    identity: string;
    data?: PitchPublicAvailability;
    error?: boolean;
  } | null>(null);
  const current = read?.identity === identity ? read : null;
  const data = current?.data;
  useEffect(() => {
    if (!open || !resourceId) return;
    let active = true;
    void api.getPublicAvailability(placeId, resourceId, from).then(
      (data) => {
        if (!active) return;
        setRead({ identity, data });
        setDate((previous) =>
          data.days.some((d) => d.date === previous && d.slots.length)
            ? previous
            : (data.days.find((d) => d.slots.length)?.date ?? data.days[0]?.date ?? from),
        );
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
    <section
      className="panel pitch-place-availability"
      aria-labelledby="pitch-place-availability-heading"
    >
      <h2 id="pitch-place-availability-heading">
        <button
          type="button"
          className="hooma-outline-control"
          aria-label="Book your pitch"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setRevision((n) => n + 1);
          }}
        >
          Book a pitch
        </button>
        {open ? <small>Step 1 of 3</small> : null}
      </h2>
      {open ? (
        <>
          <ol className="pitch-reservation-progress" aria-label="Reservation steps">
            <li aria-current="step">Choose time</li>
            <li>Account</li>
            <li>Confirm</li>
          </ol>
          {venueName ? <p className="pitch-rental-venue">{venueName}</p> : null}

          {resources.length > 1 ? (
            <label className="pitch-owner-calendar__field">
              Select field
              <select
                aria-label="Select field"
                value={resourceId}
                onChange={(event) => setResourceId(event.currentTarget.value)}
              >
                {resources.map((r) => (
                  <option key={r.resourceId} value={r.resourceId}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          ) : selectedResource ? (
            <h3>{selectedResource.name}</h3>
          ) : null}
          {!inventory ? (
            <p>Field information is temporarily unavailable.</p>
          ) : !resources.length ? (
            <p>No rentable fields are currently available.</p>
          ) : null}
          {resourceId ? (
            <>
              {data ? <p className="muted">{data.slotDurationMinutes}-minute slots</p> : null}
              <PitchRentalWeekPicker
                selectedDate={date}
                today={today}
                from={from}
                days={data?.days ?? []}
                onSelect={setDate}
                onRangeChange={(next) => {
                  setFrom(next);
                  setDate(next);
                }}
                onToday={() => {
                  const next = pitchCalendarToday(timeZone);
                  setFrom(next);
                  setDate(next);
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
                <p role="status">This field isn't open for online booking yet.</p>
              ) : (
                <section className="pitch-customer-calendar__selected" aria-live="polite">
                  <h3>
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
                    loading={false}
                    schedule={
                      selectedDay
                        ? {
                            resourceId,
                            resourceName: data.resourceName,
                            date,
                            timeZone: data.timeZone,
                            slots: selectedDay.slots.map((slot) => ({
                              ...slot,
                              status: "AVAILABLE" as const,
                            })),
                          }
                        : null
                    }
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
