import type { PitchOwnerCalendarMonth } from "@hooma/contracts/pitch";
import {
  pitchCalendarDateLabel,
  pitchCalendarDayNumber,
  pitchCalendarWeekdayLabel,
  shiftPitchCalendarDate,
} from "./pitch-calendar-time";

type Props = {
  readonly startDate: string;
  readonly selectedDate: string;
  readonly today: string;
  readonly monthData: readonly PitchOwnerCalendarMonth[];
  readonly onSelectDate: (date: string) => void;
  readonly onShift: (amount: number) => void;
  readonly onToday: () => void;
};

export function PitchOwnerDayStrip({
  startDate,
  selectedDate,
  today,
  monthData,
  onSelectDate,
  onShift,
  onToday,
}: Props) {
  const dates = Array.from({ length: 21 }, (_, index) => shiftPitchCalendarDate(startDate, index));
  const summaries = new Map(monthData.flatMap((item) => item.days).map((day) => [day.date, day]));

  return (
    <div className="pitch-owner-calendar__date-navigation">
      <div className="pitch-owner-calendar__date-toolbar" aria-label="Calendar navigation">
        <button
          type="button"
          className="pitch-calendar-button"
          onClick={() => onShift(-7)}
          aria-label="Previous seven days"
        >
          ‹
        </button>
        <button
          type="button"
          className="pitch-calendar-button pitch-calendar-button--today"
          onClick={onToday}
        >
          Today
        </button>
        <button
          type="button"
          className="pitch-calendar-button"
          onClick={() => onShift(7)}
          aria-label="Next seven days"
        >
          ›
        </button>
      </div>
      <div
        className="pitch-owner-calendar__day-strip"
        role="group"
        aria-label="Choose a calendar day"
        tabIndex={0}
      >
        {dates.map((date) => {
          const summary = summaries.get(date);
          const count = summary
            ? summary.availableCount +
              summary.reservedUnpaidCount +
              summary.reservedPaidCount +
              summary.confirmedFreeCount +
              summary.completedCount +
              summary.blockedCount
            : null;
          const markers = summary
            ? [
                ...(summary.availableCount ? ["available"] : []),
                ...(summary.reservedUnpaidCount ? ["unpaid"] : []),
                ...(summary.reservedPaidCount ? ["paid"] : []),
                ...(summary.confirmedFreeCount || summary.completedCount ? ["free"] : []),
                ...(summary.blockedCount || summary.closed ? ["blocked"] : []),
              ]
            : [];
          return (
            <button
              type="button"
              className={`pitch-owner-calendar__date-card${selectedDate === date ? " is-selected" : ""}${today === date ? " is-today" : ""}`}
              key={date}
              aria-label={`${pitchCalendarDateLabel(date)}${summary ? `, ${summary.availableCount} available, ${summary.reservedUnpaidCount} reserved unpaid, ${summary.reservedPaidCount} reserved paid, ${summary.confirmedFreeCount} confirmed free, ${summary.completedCount} completed, ${summary.blockedCount} blocked${summary.closed ? ", closed" : ""}` : ""}`}
              aria-pressed={selectedDate === date}
              onClick={() => onSelectDate(date)}
            >
              <span className="pitch-owner-calendar__date-weekday">
                {pitchCalendarWeekdayLabel(date)}
              </span>
              <span className="pitch-owner-calendar__date-number">
                {pitchCalendarDayNumber(date)}
              </span>
              <span className="pitch-owner-calendar__date-summary" aria-hidden="true">
                {count === null ? "—" : `${count} slots`}
              </span>
              <span className="pitch-owner-calendar__date-markers" aria-hidden="true">
                {markers.map((marker) => (
                  <i className={`is-${marker}`} key={marker} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
