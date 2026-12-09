import type { ReactNode } from "react";
import type { PitchResourceSummary } from "@hooma/contracts/pitch";
import { CalendarIcon } from "../ui/HoomaIcons";
import { formatPitchCalendarTime, pitchCalendarDateLabel } from "./pitch-calendar-time";
import { pitchOwnerUnavailableNotice, summarizePitchOwnerDay } from "./pitch-owner-day-status";
import { pitchSlotLabel } from "./PitchBookingRow";
import type { PitchFieldDayState } from "./usePitchOwnerAllFieldsDay";

type Props = {
  readonly date: string;
  readonly today: string;
  readonly fields: readonly (readonly [PitchResourceSummary, PitchFieldDayState])[];
  readonly onDateChange: (date: string) => void;
  readonly onPreviousDay: () => void;
  readonly onNextDay: () => void;
  readonly onOpenField: (fieldId: string) => void;
  readonly onRetry: (fieldId: string) => void;
  readonly actions?: ReactNode;
};

/**
 * Read-only all-fields view of ONE venue-local date. Each field shows what the owner-day
 * endpoint reported for it; reservations, blocks and payments are operated from that field's
 * own day view ("Open field"), so every existing protection stays on a single field.
 */
export function PitchAllFieldsDay({
  date,
  today,
  fields,
  onDateChange,
  onPreviousDay,
  onNextDay,
  onOpenField,
  onRetry,
  actions,
}: Props) {
  return (
    <section
      className="pitch-owner-calendar__selected pitch-all-fields"
      aria-labelledby="pitch-all-fields-title"
    >
      <div className="pitch-all-fields__nav">
        <button type="button" className="pitch-calendar-button" onClick={onPreviousDay}>
          Previous day
        </button>
        <label className="pitch-all-fields__date">
          Date
          <input
            type="date"
            value={date}
            onChange={(event) =>
              event.currentTarget.value && onDateChange(event.currentTarget.value)
            }
          />
        </label>
        <button type="button" className="pitch-calendar-button" onClick={onNextDay}>
          Next day
        </button>
        {date !== today ? (
          <button
            type="button"
            className="pitch-calendar-button"
            onClick={() => onDateChange(today)}
          >
            Today
          </button>
        ) : null}
      </div>
      <div className="pitch-owner-calendar__day-heading">
        <h4 id="pitch-all-fields-title">
          <CalendarIcon size={24} />
          {pitchCalendarDateLabel(date)}
        </h4>
      </div>
      {actions}
      {fields.length === 0 ? (
        <p className="muted">There are no active fields. Add or restore a field to plan its day.</p>
      ) : null}
      <ul className="pitch-all-fields__list">
        {fields.map(([field, state]) => (
          <li className="pitch-all-fields__field" key={field.id}>
            <div className="pitch-all-fields__field-head">
              <strong>{field.name}</strong>
              <button
                type="button"
                className="pitch-calendar-button"
                onClick={() => onOpenField(field.id)}
                aria-label={`Open ${field.name} to manage its day`}
              >
                Open field
              </button>
            </div>
            {state.status === "loading" ? <p role="status">Loading {field.name}…</p> : null}
            {state.status === "failed" ? (
              <>
                <p className="error" role="alert">
                  {field.name} could not be loaded: {state.message}
                </p>
                <button
                  type="button"
                  className="pitch-calendar-button pitch-all-fields__retry"
                  onClick={() => onRetry(field.id)}
                >
                  Retry {field.name}
                </button>
              </>
            ) : null}
            {state.status === "ready" ? <FieldDay state={state} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FieldDay({ state }: { readonly state: Extract<PitchFieldDayState, { status: "ready" }> }) {
  const { day } = state;
  const summary = summarizePitchOwnerDay(day);
  const notice = pitchOwnerUnavailableNotice(day.unavailableReason, day.setupMissing);
  return (
    <>
      {notice ? <p className="pitch-owner-calendar__notice">{notice}</p> : null}
      {summary.noSchedule ? <p className="muted">Closed · no opening hours</p> : null}
      {summary.hoursHidden ? (
        <p className="muted">Hours cannot be shown until booking setup is complete.</p>
      ) : summary.empty ? (
        <p className="muted">No opening hours, reservations, or blocks on this date.</p>
      ) : null}
      {!summary.empty && !summary.noSchedule ? (
        <p className="muted">
          {summary.available} available
          {summary.unavailable ? ` · ${summary.unavailable} unavailable` : ""}
          {summary.elapsed ? ` · ${summary.elapsed} elapsed` : ""} · {summary.events.length}{" "}
          reserved or blocked
        </p>
      ) : null}
      {summary.events.length ? (
        <ul className="pitch-all-fields__events">
          {summary.events.map((slot) => (
            <li key={`${slot.status}-${slot.startsAt}`}>
              <span>
                {formatPitchCalendarTime(slot.startsAt, day.timeZone)}–
                {formatPitchCalendarTime(slot.endsAt, day.timeZone)}
              </span>{" "}
              <span>{pitchSlotLabel(slot)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
