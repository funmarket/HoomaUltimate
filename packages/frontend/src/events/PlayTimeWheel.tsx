import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useRef } from "react";

const pad = (value: number) => String(value).padStart(2, "0");
const HOURS_12 = Array.from({ length: 12 }, (_, hour) => pad(hour || 12));
const HOURS_24 = Array.from({ length: 24 }, (_, hour) => pad(hour));
const MINUTES = Array.from({ length: 60 }, (_, minute) => pad(minute));
const HALVES = ["AM", "PM"];

/** One wheel. A looping one repeats its values, so the row before 00 is 59. */
function Column({
  label,
  options,
  index,
  loop = false,
  active,
  onPick,
}: {
  readonly label: string;
  readonly options: readonly string[];
  readonly index: number;
  readonly loop?: boolean;
  readonly active: boolean;
  readonly onPick: (index: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Only a person's own scroll chooses; positioning the wheel must not.
  const touched = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const count = options.length;
  const rows = loop ? [...options, ...options, ...options] : options;
  const current = loop ? index + count : index;
  const rowHeight = () => list.current!.querySelector("button")!.offsetHeight;
  useEffect(() => {
    if (active && list.current) list.current.scrollTop = current * rowHeight();
  }, [active, current]);
  useEffect(() => () => clearTimeout(settle.current), []);
  const touch = () => (touched.current = true);
  const pick = (row: number) => {
    touched.current = false;
    onPick((row + count) % count);
  };

  return (
    <div
      ref={list}
      className="play-wheel__column"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={index}
      aria-valuetext={options[index]}
      onPointerDown={touch}
      onTouchStart={touch}
      onWheel={touch}
      onKeyDown={(event) => {
        const change = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!change) return;
        event.preventDefault();
        pick(index + change);
      }}
      onScroll={() => {
        if (!touched.current) return;
        clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          if (!list.current) return;
          const row = Math.round(list.current.scrollTop / rowHeight());
          if (row !== current) pick(row);
        }, 140);
      }}
    >
      {rows.map((option, row) => (
        <button
          key={row}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-selected={row === current}
          onClick={() => pick(row)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/** Scroll-wheel kickoff time, 12 or 24 hour as the interface language writes it. */
export function PlayTimeWheel({
  value,
  active,
  onChange,
}: {
  /** `HH:MM`, 24 hour. */
  readonly value: string;
  readonly active: boolean;
  readonly onChange: (value: string) => void;
}) {
  const { t, language } = useHoomaTranslation("play");
  const [hour = 19, minute = 0] = value.split(":").map(Number);
  const twelve = new Intl.DateTimeFormat(language, { hour: "numeric" }).resolvedOptions().hour12;
  const afternoon = hour >= 12 ? 1 : 0;
  const emit = (nextHour: number, nextMinute: number) =>
    onChange(`${pad(nextHour)}:${pad(nextMinute)}`);

  return (
    <div className="play-wheel" dir="ltr">
      <Column
        label={t("kickoffTime")}
        options={twelve ? HOURS_12 : HOURS_24}
        index={twelve ? hour % 12 : hour}
        loop
        active={active}
        onPick={(next) => emit(twelve ? next + afternoon * 12 : next, minute)}
      />
      <span aria-hidden="true">:</span>
      <Column
        label={t("kickoffTime")}
        options={MINUTES}
        index={minute}
        loop
        active={active}
        onPick={(next) => emit(hour, next)}
      />
      {twelve ? (
        <Column
          label="AM / PM"
          options={HALVES}
          index={afternoon}
          active={active}
          onPick={(next) => emit((hour % 12) + next * 12, minute)}
        />
      ) : null}
    </div>
  );
}
