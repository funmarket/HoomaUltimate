import type { PitchOwnerCalendarMonth, PitchPublicCalendarMonth } from "@hooma/contracts/pitch";
import { CalendarIcon } from "../ui/HoomaIcons";
import {
  pitchCalendarDateLabel,
  pitchCalendarMonthCells,
  pitchCalendarMonthLabel,
} from "./pitch-calendar-time";

type Props = {
  readonly month: string;
  readonly monthData: PitchOwnerCalendarMonth | PitchPublicCalendarMonth | null;
  readonly audience?: "OWNER" | "CUSTOMER";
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
  audience = "OWNER",
  selectedDate,
  today,
  loading,
  onMonthChange,
  onToday,
  onSelectDate,
}: Props) {
  const summaries = new Map(monthData?.days.map((item) => [item.date, item]) ?? []);
  const cells = pitchCalendarMonthCells(month);
  const ownerMonth =
    audience === "OWNER" &&
    monthData &&
    "bookable" in monthData &&
    monthData.month === month &&
    !loading
      ? monthData
      : null;
  const monthTotals = [
    {
      label: "Available",
      marker: "is-available",
      value: ownerMonth?.days.reduce((sum, day) => sum + day.availableCount, 0),
    },
    {
      label: "Reserved",
      marker: "is-paid",
      value: ownerMonth?.days.reduce((sum, day) => sum + day.reservedCount, 0),
    },
    {
      label: "Blocked",
      marker: "is-blocked",
      value: ownerMonth?.days.reduce((sum, day) => sum + day.blockedCount, 0),
    },
    {
      label: "Completed",
      marker: "is-completed",
      value: ownerMonth?.days.reduce((sum, day) => sum + day.completedCount, 0),
    },
  ];
  return (
    <div className={`pitch-calendar-month pitch-calendar-month--${audience.toLowerCase()}`}>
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
        {audience === "OWNER" ? (
          <>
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
          </>
        ) : (
          <>
            <span>
              <i className="is-paid" />
              Fully reserved
            </span>
            <span>
              <i className="is-blocked" />
              Unavailable or closed
            </span>
          </>
        )}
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
          const ownerDay = summary && "reservedCount" in summary ? summary : null;
          const publicDay = summary && "status" in summary ? summary : null;
          const count = ownerDay
            ? ownerDay.availableCount +
              ownerDay.reservedCount +
              ownerDay.confirmedFreeCount +
              ownerDay.completedCount +
              ownerDay.blockedCount
            : (publicDay?.availableCount ?? 0);
          const markers = ownerDay
            ? [
                ...(ownerDay.availableCount ? ["is-available"] : []),
                ...(ownerDay.reservedUnpaidCount ? ["is-unpaid"] : []),
                ...(ownerDay.reservedPaidCount ? ["is-paid"] : []),
                ...(ownerDay.confirmedFreeCount || ownerDay.completedCount ? ["is-free"] : []),
                ...(ownerDay.blockedCount || ownerDay.closed ? ["is-blocked"] : []),
              ]
            : publicDay
              ? [
                  ...(publicDay.status === "AVAILABLE" ? ["is-available"] : []),
                  ...(publicDay.status === "FULL" ? ["is-paid"] : []),
                  ...(publicDay.status === "UNAVAILABLE" || publicDay.status === "CLOSED"
                    ? ["is-blocked"]
                    : []),
                ]
              : [];
          const label = ownerDay
            ? `${pitchCalendarDateLabel(date)}, ${ownerDay.availableCount} available, ${ownerDay.reservedUnpaidCount} reserved unpaid, ${ownerDay.reservedPaidCount} reserved paid, ${ownerDay.confirmedFreeCount} confirmed free, ${ownerDay.completedCount} completed, ${ownerDay.blockedCount} blocked${ownerDay.closed ? ", closed" : ""}`
            : publicDay
              ? `${pitchCalendarDateLabel(date)}, ${publicDay.status.toLowerCase()}, ${publicDay.availableCount} available`
              : `${pitchCalendarDateLabel(date)}, ${loading ? "loading details" : "availability unknown"}`;
          return (
            <div className="pitch-owner-calendar__cell" key={date}>
              <button
                type="button"
                className={`pitch-owner-calendar__day ${selected ? "is-selected" : ""} ${date === today ? "is-today" : ""}`}
                aria-label={label}
                aria-pressed={selected}
                onClick={() => onSelectDate(date)}
                disabled={audience === "OWNER" && loading}
              >
                <span>{dateNumber(date)}</span>
                <span className="pitch-owner-calendar__markers" aria-hidden="true">
                  {markers.map((marker) => (
                    <i className={`pitch-owner-calendar__marker ${marker}`} key={marker}>
                      {ownerDay && (marker === "is-paid" || marker === "is-unpaid") ? (
                        <CalendarIcon size={14} />
                      ) : null}
                    </i>
                  ))}
                </span>
                <small>
                  {ownerDay
                    ? count
                      ? `${count} slots`
                      : ownerDay.closed
                        ? "Closed"
                        : "—"
                    : publicDay
                      ? publicDay.availableCount
                        ? `${publicDay.availableCount} open`
                        : publicDay.status === "FULL"
                          ? "Full"
                          : publicDay.status === "CLOSED"
                            ? "Closed"
                            : "Unavailable"
                      : " "}
                </small>
              </button>
            </div>
          );
        })}
      </div>
      {audience === "OWNER" ? (
        <dl className="pitch-calendar-month__totals" aria-label="Monthly slot totals">
          {monthTotals.map((item) => (
            <div key={item.label}>
              <dt>
                <i className={`pitch-owner-calendar__marker ${item.marker}`} aria-hidden="true" />
                {item.label}
              </dt>
              <dd aria-label={`${item.label} slots this month`}>{item.value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {loading ? (
        <p className="muted" role="status">
          Loading month availability…
        </p>
      ) : null}
    </div>
  );
}
