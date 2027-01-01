import { Minus, Plus } from "lucide-react";
import { useId } from "react";

/** Native numeric validation with a large touch target on either side. */
export function VenueQuantityControl({
  label,
  value,
  min,
  max,
  onChange,
  compact = false,
}: {
  readonly label: string;
  readonly compact?: boolean;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}) {
  const id = useId();
  const adjust = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)));
  return (
    <div className={compact ? "venue-guide-counter" : "venues-quantity"}>
      {compact ? null : <label htmlFor={id}>{label}</label>}
      <div className="venues-quantity__controls">
        <button
          type="button"
          className={compact ? "venue-prototype-outline" : "hooma-touch-action"}
          aria-label={label + " −"}
          disabled={value <= min}
          onClick={() => adjust(-1)}
        >
          <Minus size={20} aria-hidden="true" />
        </button>
        <div className={compact ? "venue-prototype-field" : "hooma-touch-field"}>
          <input
            id={id}
            aria-label={label}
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
          className={compact ? "venue-prototype-outline" : "hooma-touch-action"}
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
