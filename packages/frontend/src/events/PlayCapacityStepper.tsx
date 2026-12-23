import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";

/** Thumb-sized player count; empty still means no limit. */
export function PlayCapacityStepper({
  defaultValue,
  format,
}: {
  readonly defaultValue: string;
  /** The picked format, shown as a reminder of its full roster. */
  readonly format: {
    readonly label: string;
    readonly players: number;
    readonly picked: boolean;
  };
}) {
  const { t } = useHoomaTranslation("play");
  const [value, setValue] = useState(defaultValue || String(format.players));
  // Picking a format fills its full roster; the organiser can still change or clear it.
  useEffect(() => {
    if (format.picked) setValue(String(format.players));
  }, [format.players, format.picked]);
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
      <small>
        <bdi>{format.label}</bdi> {t("playFullRoster")}
      </small>
    </div>
  );
}
