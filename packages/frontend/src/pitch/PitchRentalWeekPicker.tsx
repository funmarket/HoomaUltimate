import { useEffect, useRef } from "react";
import { pitchCalendarDateLabel, pitchCalendarMonthLabel } from "./pitch-calendar-time";

const WEEK_LENGTH = 7;

function asUtcDate(date: string) {
  return new Date(`${date}T12:00:00.000Z`);
}

function offsetDate(date: Date, days: number) {
  const shifted = new Date(date);
  shifted.setUTCDate(date.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

const weekdayLabel = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });

export function PitchRentalWeekPicker({
  selectedDate,
  today,
  onSelect,
  onToday,
  from = selectedDate,
  days,
  onRangeChange = onSelect,
}: {
  readonly from?: string;
  readonly days?: readonly { readonly date: string; readonly slots: readonly unknown[] }[];
  readonly onRangeChange?: (date: string) => void;
  readonly selectedDate: string;
  readonly today: string;
  readonly onSelect: (date: string) => void;
  readonly onToday: () => void;
}) {
  const dates = useRef<HTMLDivElement>(null);
  const selectedDay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const viewport = dates.current;
    const active = selectedDay.current;
    if (!viewport || !active) return;
    const visible = viewport.getBoundingClientRect();
    const current = active.getBoundingClientRect();
    if (current.right > visible.right) viewport.scrollLeft += current.right - visible.right + 3;
    if (current.left < visible.left) viewport.scrollLeft += current.left - visible.left - 3;
  }, [selectedDate]);

  const selected = asUtcDate(from);
  const datesInRange = Array.from({ length: WEEK_LENGTH }, (_, index) =>
    offsetDate(selected, index),
  );
  return (
    <div className="pitch-rental-week" role="group" aria-label="Choose a rental date">
      <div className="pitch-rental-week__heading">
        <strong>{pitchCalendarMonthLabel(selectedDate.slice(0, 7))}</strong>
        <div className="pitch-rental-week__navigation">
          <button className="hooma-outline-control" onClick={onToday} type="button">
            Today
          </button>
          <button
            aria-label="Previous week"
            className="hooma-outline-control"
            disabled={from <= today}
            onClick={() =>
              onRangeChange(
                offsetDate(selected, -WEEK_LENGTH) < today
                  ? today
                  : offsetDate(selected, -WEEK_LENGTH),
              )
            }
            type="button"
          >
            ‹
          </button>
          <button
            aria-label="Next week"
            className="hooma-outline-control"
            onClick={() => onRangeChange(offsetDate(selected, WEEK_LENGTH))}
            type="button"
          >
            ›
          </button>
        </div>
      </div>
      <div ref={dates} className="pitch-rental-week__dates">
        {datesInRange.map((key) => (
          <button
            aria-label={pitchCalendarDateLabel(key)}
            disabled={key < today}
            data-empty={days?.find((day) => day.date === key)?.slots.length === 0 || undefined}
            aria-current={key === today ? "date" : undefined}
            aria-pressed={key === selectedDate}
            className="hooma-outline-control pitch-rental-week__day"
            key={key}
            onClick={() => onSelect(key)}
            ref={key === selectedDate ? selectedDay : undefined}
            type="button"
          >
            <span>{weekdayLabel.format(asUtcDate(key))}</span>
            <strong>{Number(key.slice(-2))}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
