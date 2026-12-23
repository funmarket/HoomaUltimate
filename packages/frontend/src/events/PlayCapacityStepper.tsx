import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";

/** Thumb-sized player count; empty still means no limit. */
export function PlayCapacityStepper({ defaultValue }: { readonly defaultValue: string }) {
  const { t } = useHoomaTranslation("play");
  const [value, setValue] = useState(defaultValue);
  const step = (change: number) => {
    const next = (Number(value) || (change > 0 ? 9 : 11)) + change;
    setValue(String(Math.min(1000, Math.max(1, next))));
  };
  return (
    <div className="play-create__stepper">
      <span>{t("capacity")}</span>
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
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="button" aria-label={`${t("capacity")} +`} onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}
