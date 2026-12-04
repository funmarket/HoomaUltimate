import { useId } from "react";
import {
  PITCH_MAX_SLOT_DURATION_MINUTES,
  PITCH_MIN_SLOT_DURATION_MINUTES,
  PITCH_SLOT_DURATION_STEP_MINUTES,
  pitchNewSlotDurationSchema,
} from "@hooma/contracts/pitch";

const PRESETS = [60, 90, 120] as const;

function nextDuration(value: number, direction: -1 | 1) {
  const step = PITCH_SLOT_DURATION_STEP_MINUTES;
  // If a saved legacy value is off the grid, the first click finds a valid
  // duration in the chosen direction rather than propagating the old remainder.
  const next = direction > 0 ? Math.floor(value / step) + 1 : Math.ceil(value / step) - 1;
  return Math.max(
    PITCH_MIN_SLOT_DURATION_MINUTES,
    Math.min(PITCH_MAX_SLOT_DURATION_MINUTES, next * step),
  );
}

export function PitchSlotDurationControl({
  value,
  onChange,
  disabled = false,
}: {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly disabled?: boolean;
}) {
  const id = useId();
  const isLegacy = !pitchNewSlotDurationSchema.safeParse(value).success;
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  const display = [hours ? `${hours}h` : "", minutes ? `${minutes}m` : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset
      className="pitch-duration"
      disabled={disabled}
      aria-describedby={isLegacy ? id : undefined}
    >
      <legend>Slot duration</legend>
      <div className="pitch-duration__stepper">
        <button
          type="button"
          className="hooma-outline-control pitch-duration__step"
          aria-label="Decrease slot duration by 30 minutes"
          disabled={value <= PITCH_MIN_SLOT_DURATION_MINUTES}
          onClick={() => onChange(nextDuration(value, -1))}
        >
          −
        </button>
        <span className="pitch-duration__value" aria-live="polite" aria-atomic="true">
          <strong>{value} min</strong>
          {display ? <small>{display}</small> : null}
        </span>
        <button
          type="button"
          className="hooma-outline-control pitch-duration__step"
          aria-label="Increase slot duration by 30 minutes"
          disabled={value >= PITCH_MAX_SLOT_DURATION_MINUTES}
          onClick={() => onChange(nextDuration(value, 1))}
        >
          +
        </button>
      </div>
      <div className="pitch-duration__presets">
        {PRESETS.map((preset) => (
          <button
            type="button"
            key={preset}
            className="hooma-outline-control hooma-action pitch-duration__preset"
            aria-pressed={value === preset}
            onClick={() => onChange(preset)}
          >
            {preset} min
          </button>
        ))}
      </div>
      {isLegacy ? (
        <p id={id} className="pitch-duration__legacy">
          Your current saved duration is unchanged. New durations start at 60 minutes in 30-minute
          increments.
        </p>
      ) : null}
    </fieldset>
  );
}
