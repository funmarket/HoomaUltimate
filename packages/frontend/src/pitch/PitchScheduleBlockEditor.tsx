import { useState, type FormEvent } from "react";
import type {
  PitchResourceSummary,
  PitchScheduleBlockCreateInput,
  PitchScheduleBlockReason,
} from "@hooma/contracts/pitch";
import { pitchCalendarClockInput, pitchVenueLocalDateTimeToIso } from "./pitch-calendar-time";

const REASONS: readonly [PitchScheduleBlockReason, string][] = [
  ["OWNER_BLOCK", "Owner unavailable"],
  ["PHONE_RESERVATION", "Phone reservation"],
  ["MAINTENANCE", "Maintenance"],
  ["PRIVATE_EVENT", "Private event"],
  ["CLOSED", "Closed"],
];

export type PitchScheduleBlockSubmission = PitchScheduleBlockCreateInput & {
  readonly resourceId: string;
  readonly date: string;
};

export function PitchScheduleBlockEditor({
  resources,
  resourceId,
  date,
  timeZone,
  initialStartsAt,
  initialEndsAt,
  saving,
  onResourceChange,
  onDateChange,
  onSave,
  onCancel,
}: {
  readonly resources: readonly PitchResourceSummary[];
  readonly resourceId: string;
  readonly date: string;
  readonly timeZone: string | null;
  readonly initialStartsAt?: string;
  readonly initialEndsAt?: string;
  readonly saving: boolean;
  readonly onResourceChange: (resourceId: string) => void;
  readonly onDateChange: (date: string) => void;
  readonly onSave: (submission: PitchScheduleBlockSubmission) => void;
  readonly onCancel: () => void;
}) {
  const [startTime, setStartTime] = useState(() =>
    initialStartsAt ? pitchCalendarClockInput(initialStartsAt, timeZone) : "",
  );
  const [endTime, setEndTime] = useState(() =>
    initialEndsAt ? pitchCalendarClockInput(initialEndsAt, timeZone) : "",
  );
  const [reason, setReason] = useState<PitchScheduleBlockReason>("PHONE_RESERVATION");
  const [note, setNote] = useState("");
  const [validationError, setValidationError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");
    const startsAt = pitchVenueLocalDateTimeToIso(`${date}T${startTime}`, timeZone);
    const endsAt = pitchVenueLocalDateTimeToIso(`${date}T${endTime}`, timeZone);
    if (startsAt.kind === "NONEXISTENT" || endsAt.kind === "NONEXISTENT") {
      setValidationError("That time does not exist because of the venue's clock change.");
      return;
    }
    if (startsAt.kind === "AMBIGUOUS" || endsAt.kind === "AMBIGUOUS") {
      setValidationError("That time occurs twice because of the venue's clock change.");
      return;
    }
    if (startsAt.kind !== "OK" || endsAt.kind !== "OK") {
      setValidationError("Enter a valid date and time.");
      return;
    }
    if (Date.parse(endsAt.iso) <= Date.parse(startsAt.iso)) {
      setValidationError("End time must be after start time.");
      return;
    }
    onSave({
      resourceId,
      date,
      startsAt: startsAt.iso,
      endsAt: endsAt.iso,
      reason,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }

  return (
    <form className="pitch-owner-calendar__block-editor" onSubmit={submit}>
      <div>
        <p className="eyebrow">RESERVE TIME OFFLINE</p>
        <small>Record an owner block or a phone reservation on this field.</small>
        <small>{timeZone ? `Times use venue time · ${timeZone}` : "Times use UTC"}</small>
      </div>
      <label>
        Field
        <select
          aria-label="Field to block"
          value={resourceId}
          onChange={(event) => onResourceChange(event.currentTarget.value)}
          required
        >
          {resources
            .filter((resource) => !resource.archivedAt)
            .map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resource.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Date
        <input
          aria-label="Block date"
          type="date"
          value={date}
          onChange={(event) => onDateChange(event.currentTarget.value)}
          required
        />
      </label>
      <div className="pitch-owner-calendar__block-editor-times">
        <label>
          Start time
          <input
            aria-label="Start time"
            type="time"
            value={startTime}
            onChange={(event) => setStartTime(event.currentTarget.value)}
            required
          />
        </label>
        <label>
          End time
          <input
            aria-label="End time"
            type="time"
            value={endTime}
            onChange={(event) => setEndTime(event.currentTarget.value)}
            required
          />
        </label>
      </div>
      <label>
        Purpose
        <select
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value as PitchScheduleBlockReason)}
        >
          {REASONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Internal note (optional)
        <textarea
          aria-label="Internal note"
          value={note}
          maxLength={1000}
          rows={2}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
      </label>
      {reason === "PHONE_RESERVATION" ? (
        <p className="muted" role="note">
          This records an offline phone reservation as an unavailable time block. It does not create
          a customer, booking, or payment record.
        </p>
      ) : null}
      {validationError ? (
        <p className="error" role="alert">
          {validationError}
        </p>
      ) : null}
      <div className="pitch-owner-calendar__block-editor-actions">
        <button className="button button--secondary" type="submit" disabled={saving}>
          {saving
            ? "Saving…"
            : reason === "PHONE_RESERVATION"
              ? "Record phone reservation"
              : "Create block"}
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
