import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useRef } from "react";

const ROW = 34;
const pad = (value: number) => String(value).padStart(2, "0");

type Option = { readonly value: number; readonly label: string };

function Column({
  label,
  options,
  value,
  active,
  onPick,
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value: number;
  readonly active: boolean;
  readonly onPick: (value: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Only a person's own scroll chooses; positioning the wheel must not.
  const touched = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const index = options.findIndex((option) => option.value === value);
  useEffect(() => {
    if (active && list.current) list.current.scrollTop = index * ROW;
  }, [active, index]);
  useEffect(() => () => clearTimeout(settle.current), []);
  const touch = () => (touched.current = true);

  return (
    <div
      ref={list}
      className="play-wheel__column"
      role="listbox"
      aria-label={label}
      onPointerDown={touch}
      onTouchStart={touch}
      onWheel={touch}
      onScroll={() => {
        if (!touched.current) return;
        clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          const next = options[Math.round((list.current?.scrollTop ?? 0) / ROW)];
          touched.current = false;
          if (next && next.value !== value) onPick(next.value);
        }, 140);
      }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === value}
          onClick={() => {
            touched.current = false;
            onPick(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Scroll-wheel kickoff time, 12 or 24 hour as the interface language writes it. */
export function PlayTimeWheel({
  value,
  active,
  chosen,
  onChange,
}: {
  /** `HH:MM`, 24 hour. */
  readonly value: string;
  readonly active: boolean;
  readonly chosen: boolean;
  readonly onChange: (value: string) => void;
}) {
  const { t, language } = useHoomaTranslation("play");
  const [hour = 19, minute = 0] = value.split(":").map(Number);
  const twelve = new Intl.DateTimeFormat(language, { hour: "numeric" }).resolvedOptions().hour12;
  const afternoon = hour >= 12 ? 1 : 0;
  const emit = (nextHour: number, nextMinute: number) =>
    onChange(`${pad(nextHour)}:${pad(nextMinute)}`);
  const hours = twelve
    ? Array.from({ length: 12 }, (_, i) => ({ value: (i + 1) % 12, label: pad(i + 1) }))
    : Array.from({ length: 24 }, (_, i) => ({ value: i, label: pad(i) }));
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), minute])]
    .sort((a, b) => a - b)
    .map((option) => ({ value: option, label: pad(option) }));

  return (
    <div className="play-wheel" data-chosen={chosen} dir="ltr">
      <Column
        label={t("kickoffTime")}
        options={hours}
        value={twelve ? hour % 12 : hour}
        active={active}
        onPick={(next) => emit(twelve ? next + afternoon * 12 : next, minute)}
      />
      <span aria-hidden="true">:</span>
      <Column
        label={t("kickoffTime")}
        options={minutes}
        value={minute}
        active={active}
        onPick={(next) => emit(hour, next)}
      />
      {twelve ? (
        <Column
          label="AM / PM"
          options={[
            { value: 0, label: "AM" },
            { value: 1, label: "PM" },
          ]}
          value={afternoon}
          active={active}
          onPick={(next) => emit((hour % 12) + next * 12, minute)}
        />
      ) : null}
    </div>
  );
}
