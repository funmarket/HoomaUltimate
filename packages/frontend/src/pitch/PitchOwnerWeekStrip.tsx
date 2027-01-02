import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { PitchOwnerCalendarMonth } from "@hooma/contracts/pitch";
import { shiftPitchCalendarDate } from "./pitch-calendar-time";
import { usePitchText } from "./use-pitch-text";

/** One week around the chosen day. Past days stay selectable: owners review them. */
export function PitchOwnerWeekStrip({
  selectedDate,
  today,
  monthData,
  monthView,
  onToggleMonth,
  onSelectDate,
  onToday,
}: {
  readonly selectedDate: string;
  readonly today: string;
  readonly monthData: PitchOwnerCalendarMonth | null;
  readonly monthView: boolean;
  readonly onToggleMonth: () => void;
  readonly onSelectDate: (date: string) => void;
  readonly onToday: () => void;
}) {
  const { t, language } = usePitchText();
  const weekday = new Date(`${selectedDate}T12:00:00.000Z`).getUTCDay();
  const start = shiftPitchCalendarDate(selectedDate, -((weekday + 6) % 7));
  const format = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(
      new Date(`${date}T12:00:00.000Z`),
    );
  return (
    <div className="pitch-week-strip">
      <div className="pitch-week-strip__controls">
        <span className="pitch-label">{t("date")}</span>
        <button
          type="button"
          className="pitch-icon-button"
          aria-label={t("previousDays")}
          onClick={() => onSelectDate(shiftPitchCalendarDate(selectedDate, -7))}
        >
          <ChevronLeft size={22} />
        </button>
        {monthView ? (
          <span />
        ) : (
          <button type="button" className="pitch-week-strip__today" onClick={onToday}>
            {t("today")}
          </button>
        )}
        <button
          type="button"
          className="pitch-icon-button"
          aria-label={t("monthView")}
          aria-pressed={monthView}
          onClick={onToggleMonth}
        >
          <CalendarDays size={22} />
        </button>
        <button
          type="button"
          className="pitch-icon-button"
          aria-label={t("nextDays")}
          onClick={() => onSelectDate(shiftPitchCalendarDate(selectedDate, 7))}
        >
          <ChevronRight size={22} />
        </button>
      </div>
      <ul className="pitch-dayrail" aria-label={t("chooseDate")}>
        {Array.from({ length: 7 }, (_, index) => {
          const date = shiftPitchCalendarDate(start, index);
          const day = monthData?.days.find((item) => item.date === date);
          return (
            <li key={date}>
              <button
                type="button"
                className={date === today ? "is-today" : undefined}
                aria-pressed={date === selectedDate}
                aria-label={format(date, { weekday: "long", month: "long", day: "numeric" })}
                onClick={() => onSelectDate(date)}
              >
                <span>{format(date, { weekday: "short" })}</span>
                <strong>{format(date, { day: "numeric" })}</strong>
                <i data-booked={Boolean(day && day.reservedCount > 0)} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
