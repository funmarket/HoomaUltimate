import "./play-form.css";
import type { ReactNode } from "react";
import "./play-match.css";

type NumberProps = {
  readonly label: string;
  readonly name?: string;
  readonly min: number;
  readonly max?: number;
  /** How much one tap changes it. */
  readonly by?: number;
  /** Where counting starts from an empty value. */
  readonly blank?: number;
  readonly required?: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
};

/** A thumb-sized number: minus, the typed value, plus. Empty means no limit unless it is required. */
export function PlayNumber({
  label,
  name,
  min,
  max,
  by = 1,
  blank = min,
  required = false,
  value,
  onChange,
}: NumberProps) {
  const step = (change: number) => {
    const next = value === "" ? blank : Number(value) + change;
    onChange(String(Math.min(max ?? Infinity, Math.max(min, next))));
  };
  return (
    <div className="play-stepper">
      <button type="button" aria-label={`${label} −`} onClick={() => step(-by)}>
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
      <button type="button" aria-label={`${label} +`} onClick={() => step(by)}>
        +
      </button>
    </div>
  );
}

/** A number under its own heading. */
export function PlayStepper({
  children,
  ...number
}: NumberProps & {
  /** The reminder under the number. */
  readonly children?: ReactNode;
}) {
  return (
    <fieldset className="play-group">
      <legend>{number.label}</legend>
      <PlayNumber {...number} />
      {children ? <p className="play-hint">{children}</p> : null}
    </fieldset>
  );
}
