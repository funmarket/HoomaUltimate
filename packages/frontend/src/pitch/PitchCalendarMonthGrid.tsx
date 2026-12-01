import type { PitchOwnerCalendarMonth } from "@hooma/contracts/pitch";
import {
  pitchCalendarDateLabel,
  pitchCalendarMonthCells,
  pitchCalendarMonthLabel,
} from "./pitch-calendar-time";

type Props = {
  readonly month: string;
  readonly monthData: PitchOwnerCalendarMonth | null;
  readonly selectedDate: string;
  readonly today: string;
  readonly loading: boolean;
  readonly onMonthChange: (amount: number) => void;
  readonly onToday: () => void;
  readonly onSelectDate: (date: string) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateNumber(date: string) {
  return String(Number(date.slice(-2)));
}

export function PitchCalendarMonthGrid({
  month,
  monthData,
  selectedDate,
  today,
  loading,
  onMonthChange,
  onToday,
  onSelectDate,
}: Props) {
  const summaries = new Map(monthData?.days.map((item) => [item.date, item]) ?? []);
  const cells = pitchCalendarMonthCells(month);
  return (
    <>
      <div className="pitch-owner-calendar__toolbar" aria-label="Calendar navigation">
        <button
          type="button"
          className="pitch-calendar-button"
          onClick={() => onMonthChange(-1)}
          aria-label="Previous month"
        >
          ‹
        </button>
        <h4 aria-live="polite">{pitchCalendarMonthLabel(month)}</h4>
        <button
          type="button"
          className="pitch-calendar-button"
          onClick={() => onMonthChange(1)}
          aria-label="Next month"
        >
          ›
        </button>
        <button
          type="button"
          className="pitch-calendar-button pitch-calendar-button--today"
          onClick={onToday}
        >
          Today
        </button>
      </div>
      <div className="pitch-owner-calendar__legend" aria-label="Calendar status legend">
        <span>
          <i className="is-available" />
          Available
        </span>
        <span>
          <i className="is-unpaid" />
          Reserved · unpaid
        </span>
        <span>
          <i className="is-paid" />
          Reserved · paid
        </span>
        <span>
          <i className="is-blocked" />
          Closed or blocked
        </span>
        <span>
          <i className="is-free" />
          Confirmed free
        </span>
      </div>
      <div
        className="pitch-owner-calendar__grid"
        role="group"
        aria-label={`${pitchCalendarMonthLabel(month)} Pitch calendar`}
      >
        {WEEKDAYS.map((weekday) => (
          <div className="pitch-owner-calendar__weekday" aria-hidden="true" key={weekday}>
            {weekday}
          </div>
        ))}
        {cells.map((date, index) => {
          if (!date)
            return (
              <div
                className="pitch-owner-calendar__blank"
                aria-hidden="true"
                key={`blank-${index}`}
              />
            );
          const summary = summaries.get(date);
          const selected = selectedDate === date;
          const count = summary
            ? summary.availableCount +
              summary.reservedCount +
              summary.confirmedFreeCount +
              summary.completedCount +
              summary.blockedCount
            : 0;
          const markers = summary
            ? [
                ...(summary.availableCount ? ["is-available"] : []),
                ...(summary.reservedUnpaidCount ? ["is-unpaid"] : []),
                ...(summary.reservedPaidCount ? ["is-paid"] : []),
                ...(summary.confirmedFreeCount || summary.completedCount ? ["is-free"] : []),
                ...(summary.blockedCount || summary.closed ? ["is-blocked"] : []),
              ]
            : ["is-closed"];
          return (
            <div className="pitch-owner-calendar__cell" key={date}>
              <button
                type="button"
                className={`pitch-owner-calendar__day ${selected ? "is-selected" : ""} ${date === today ? "is-today" : ""}`}
                aria-label={`${pitchCalendarDateLabel(date)}${summary ? `, ${summary.availableCount} available, ${summary.reservedUnpaidCount} reserved unpaid, ${summary.reservedPaidCount} reserved paid, ${summary.confirmedFreeCount} confirmed free, ${summary.completedCount} completed, ${summary.blockedCount} blocked${summary.closed ? ", closed" : ""}` : ", loading details"}`}
                aria-pressed={selected}
                onClick={() => onSelectDate(date)}
                disabled={loading}
              >
                <span>{dateNumber(date)}</span>
                <span className="pitch-owner-calendar__markers" aria-hidden="true">
                  {markers.map((marker) => (
                    <i className={`pitch-owner-calendar__marker ${marker}`} key={marker} />
                  ))}
                </span>
                <small>
                  {summary ? (count ? `${count} slots` : summary.closed ? "Closed" : "—") : " "}
                </small>
              </button>
            </div>
          );
        })}
      </div>
      {loading ? (
        <p className="muted" role="status">
          Loading month availability…
        </p>
      ) : null}
    </>
  );
}
