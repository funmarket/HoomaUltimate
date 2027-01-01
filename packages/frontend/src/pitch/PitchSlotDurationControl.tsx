import { Minus, Plus } from "lucide-react";
import { usePitchText } from "./use-pitch-text";
import { adjustPitchSlotDuration } from "./pitch-slot-duration";

export function PitchSlotDurationControl({
  value,
  onChange,
}: {
  readonly value: number;
  readonly onChange: (minutes: number) => void;
}) {
  const { t } = usePitchText();
  return (
    <fieldset className="pitch-slot-duration">
      <legend>{t("rentalSlotDuration")}</legend>
      <div className="pitch-slot-duration__stepper">
        <button
          type="button"
          aria-label={t("subtractThirtyMinutes")}
          disabled={value <= 30}
          onClick={() => onChange(adjustPitchSlotDuration(value, -1))}
        >
          <Minus size={20} />
        </button>
        <output aria-live="polite">{t("slotMinutes", { minutes: value })}</output>
        <button
          type="button"
          aria-label={t("addThirtyMinutes")}
          disabled={value >= 1440}
          onClick={() => onChange(adjustPitchSlotDuration(value, 1))}
        >
          <Plus size={20} />
        </button>
      </div>
    </fieldset>
  );
}
