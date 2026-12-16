import type { PitchPublicCalendarDay } from "@hooma/contracts/pitch";
import { shiftPitchCalendarDate } from "./pitch-calendar-time";

export const PITCH_DATE_STRIP_DAYS = 7;

const DAY_STATUS_LABEL = {
  AVAILABLE: (count: number) => (count === 1 ? "1 time" : `${count} times`),
  FULL: () => "Full",
  UNAVAILABLE: () => "Unavailable",
  CLOSED: () => "Closed",
} as const;

function chipParts(date: string) {
  const instant = new Date(`${date}T12:00:00.000Z`);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(instant);
  return {
    weekday: format({ weekday: "short" }),
    day: format({ day: "numeric" }),
    month: format({ month: "short" }),
    full: format({ weekday: "long", month: "long", day: "numeric" }),
  };
}

/**
 * Customer date picker: a one-week strip of day cards with the venue's own availability counts.
 * Counts come from the public month projection; a day without a summary yet shows no count.
 */
export function PitchDateStrip({
  windowStart,
  today,
  selectedDate,
  days,
  onSelect,
  onToday,
  onWindowChange,
}: {
  readonly windowStart: string;
  readonly today: string;
  readonly selectedDate: string;
  readonly days: ReadonlyMap<string, PitchPublicCalendarDay>;
  readonly onSelect: (date: string) => void;
  readonly onToday: () => void;
  readonly onWindowChange: (windowStart: string) => void;
}) {
  const dates = Array.from({ length: PITCH_DATE_STRIP_DAYS }, (_, index) =>
    shiftPitchCalendarDate(windowStart, index),
  );
  const previousStart = shiftPitchCalendarDate(windowStart, -PITCH_DATE_STRIP_DAYS);
  return (
    <div className="pitch-date-strip">
      <div className="pitch-date-strip__controls">
        <button
          type="button"
          className="pitch-date-strip__nav"
          aria-label="Previous days"
          disabled={windowStart <= today}
          onClick={() => onWindowChange(previousStart < today ? today : previousStart)}
        >
          ‹
        </button>
        <button
          type="button"
          className="pitch-date-strip__nav pitch-date-strip__today"
          onClick={onToday}
        >
          Today
        </button>
        <label className="pitch-date-strip__picker">
          <span>Other date</span>
          <input
            type="date"
            min={today}
            value={selectedDate}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (value && value >= today) onSelect(value);
            }}
          />
        </label>
        <button
          type="button"
          className="pitch-date-strip__nav"
          aria-label="Next days"
          onClick={() => onWindowChange(shiftPitchCalendarDate(windowStart, PITCH_DATE_STRIP_DAYS))}
        >
          ›
        </button>
      </div>
      <ul className="pitch-date-strip__days" aria-label="Choose a date">
        {dates.map((date) => {
          const summary = days.get(date);
          const parts = chipParts(date);
          const selected = date === selectedDate;
          const label = summary
            ? DAY_STATUS_LABEL[summary.status](summary.availableCount)
            : date < today
              ? "Past"
              : "";
          return (
            <li key={date}>
              <button
                type="button"
                className={`pitch-date-strip__day${date === today ? " is-today" : ""}`}
                aria-pressed={selected}
                aria-label={`${parts.full}${label ? `, ${label}` : ""}`}
                disabled={date < today}
                onClick={() => onSelect(date)}
              >
                <span className="pitch-date-strip__weekday">
                  {date === today ? "Today" : parts.weekday}
                </span>
                <strong>{parts.day}</strong>
                <span className="pitch-date-strip__count">{label || parts.month}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
