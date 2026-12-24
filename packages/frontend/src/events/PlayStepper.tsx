import "./play-form.css";
import type { ReactNode } from "react";
import "./play-match.css";

/** A thumb-sized number: minus, the typed value, plus. Empty means no limit unless it is required. */
export function PlayStepper({
  label,
  name,
  min,
  max,
  blank = min,
  required = false,
  value,
  onChange,
  children,
}: {
  readonly label: string;
  readonly name?: string;
  readonly min: number;
  readonly max?: number;
  /** Where counting starts from an empty value. */
  readonly blank?: number;
  readonly required?: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The reminder under the number. */
  readonly children?: ReactNode;
}) {
  const step = (change: number) => {
    const next = value === "" ? blank : Number(value) + change;
    onChange(String(Math.min(max ?? Infinity, Math.max(min, next))));
  };
  return (
    <fieldset className="play-group">
      <legend>{label}</legend>
      <div className="play-stepper">
        <button type="button" aria-label={`${label} −`} onClick={() => step(-1)}>
          −
        </button>
        <input
          name={name}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          required={required}
          placeholder={required ? undefined : "∞"}
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" aria-label={`${label} +`} onClick={() => step(1)}>
          +
        </button>
      </div>
      {children ? <p className="play-hint">{children}</p> : null}
    </fieldset>
  );
}
