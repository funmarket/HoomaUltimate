import { useHoomaTranslation } from "@hooma/ui";
import type { ReactNode } from "react";

/** Thumb-sized player count; empty still means no limit. */
export function PlayCapacityStepper({
  value,
  onChange,
  children,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The reminder under the count. */
  readonly children: ReactNode;
}) {
  const { t } = useHoomaTranslation("play");
  const step = (change: number) => {
    const next = (Number(value) || (change > 0 ? 9 : 11)) + change;
    onChange(String(Math.min(1000, Math.max(1, next))));
  };
  return (
    <fieldset className="play-group">
      <legend>{t("capacity")}</legend>
      <div className="play-stepper">
        <button type="button" aria-label={`${t("capacity")} −`} onClick={() => step(-1)}>
          −
        </button>
        <input
          name="capacity"
          type="number"
          inputMode="numeric"
          min="1"
          max="1000"
          placeholder="∞"
          aria-label={t("capacity")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" aria-label={`${t("capacity")} +`} onClick={() => step(1)}>
          +
        </button>
      </div>
      <p className="play-hint">{children}</p>
    </fieldset>
  );
}
