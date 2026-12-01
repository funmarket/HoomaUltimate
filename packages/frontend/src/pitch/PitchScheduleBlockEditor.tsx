import { useState } from "react";
import type { PitchOwnerCalendarSlot, PitchScheduleBlockReason } from "@hooma/contracts/pitch";
import { formatPitchCalendarTime } from "./pitch-calendar-time";

type AvailableSlot = Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>;

const REASONS: readonly [PitchScheduleBlockReason, string][] = [
  ["OWNER_BLOCK", "Owner unavailable"],
  ["PHONE_RESERVATION", "Phone reservation"],
  ["MAINTENANCE", "Maintenance"],
  ["PRIVATE_EVENT", "Private event"],
  ["CLOSED", "Closed"],
];

export function PitchScheduleBlockEditor({
  slot,
  date,
  timeZone,
  saving,
  onSave,
  onCancel,
}: {
  readonly slot: AvailableSlot;
  readonly date: string;
  readonly timeZone: string | null;
  readonly saving: boolean;
  readonly onSave: (reason: PitchScheduleBlockReason) => void;
  readonly onCancel: () => void;
}) {
  const [reason, setReason] = useState<PitchScheduleBlockReason>("PHONE_RESERVATION");
  return (
    <form
      className="pitch-owner-calendar__block-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(reason);
      }}
    >
      <div>
        <p className="eyebrow">RESERVE THIS TIME</p>
        <strong>
          {date} · {formatPitchCalendarTime(slot.startsAt, timeZone)}–
          {formatPitchCalendarTime(slot.endsAt, timeZone)}
        </strong>
        <small>Venue time{timeZone ? ` · ${timeZone}` : " · UTC"}</small>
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
      {reason === "PHONE_RESERVATION" ? (
        <p className="muted" role="note">
          This records an offline phone reservation as an unavailable time block. It does not create
          a customer booking or payment record.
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
          Keep available
        </button>
      </div>
    </form>
  );
}
