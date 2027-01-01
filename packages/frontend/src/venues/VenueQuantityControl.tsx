import { Minus, Plus } from "lucide-react";
import { useId } from "react";

/** Native numeric validation with a large touch target on either side. */
export function VenueQuantityControl({
  label,
  value,
  min,
  max,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}) {
  const id = useId();
  const adjust = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)));
  return (
    <div className="venues-quantity">
      <label htmlFor={id}>{label}</label>
      <div className="venues-quantity__controls">
        <button
          type="button"
          className="hooma-touch-action"
          aria-label={label + " −"}
          disabled={value <= min}
          onClick={() => adjust(-1)}
        >
          <Minus size={20} aria-hidden="true" />
        </button>
        <div className="hooma-touch-field">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            required
            value={value || ""}
            onChange={(event) => onChange(Number(event.currentTarget.value))}
          />
        </div>
        <button
          type="button"
          className="hooma-touch-action"
          aria-label={label + " +"}
          disabled={value >= max}
          onClick={() => adjust(1)}
        >
          <Plus size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
