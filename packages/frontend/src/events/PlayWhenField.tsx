import "./play-form.css";
import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { CheckIcon, ClockIcon } from "./PlayIcons";
import { PlayTimeWheel } from "./PlayTimeWheel";
import "./play-when.css";

const HOURS = ["19:00", "20:00", "21:00", "22:00"];
const DURATIONS = [60, 90, 120];
const DEFAULT_DURATION = 90;
const pad = (value: number) => String(value).padStart(2, "0");
const localDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** What a datetime-local field holds. */
export const localDateTime = (date: Date) =>
  `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const minutesBetween = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 60_000);

/** Day, kickoff and duration by tap. The native datetime value behind them is what the form sends. */
export function PlayWhenField({
  defaultStart,
  defaultEnd,
  active = true,
  optional = false,
  kickoffOnly = false,
  legends,
}: {
  readonly defaultStart: string;
  readonly defaultEnd: string;
  /** Whether the screen is shown; the wheel can only be positioned then. */
  readonly active?: boolean;
  /** The time may be left open. */
  readonly optional?: boolean;
  /** A match with no length to choose. One already played can still be given its kickoff. */
  readonly kickoffOnly?: boolean;
  /** Other words above the day and the time, for what is not a match. */
  readonly legends?: { readonly day: string; readonly time: string };
}) {
  const { t, language } = useHoomaTranslation("play");
  const [start, setStart] = useState(defaultStart);
  // Zero is no end time. A prefilled end is kept: as a length if it is one, else as typed.
  const prefilled = defaultStart && defaultEnd ? minutesBetween(defaultStart, defaultEnd) : 0;
  const [duration, setDuration] = useState<number | "custom">(
    !defaultEnd ? DEFAULT_DURATION : DURATIONS.includes(prefilled) ? prefilled : "custom",
  );
  const [customEnd, setCustomEnd] = useState(defaultEnd);
  const [day = "", time = ""] = start.split("T");
  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  const dayOfMonth = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const dayNumber = new Intl.DateTimeFormat(language, { day: "numeric" });
  const clock = new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const minutes = new Intl.NumberFormat(language, { style: "unit", unit: "minute" });
  const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
  const days = Array.from({ length: 4 }, (_, offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return {
      value: localDate(date),
      label: capitalized(offset < 2 ? relative.format(offset, "day") : weekday.format(date)),
      // Tomorrow says enough on its own.
      date:
        offset === 1 ? "" : `${offset ? "" : `${weekday.format(date)} `}${dayNumber.format(date)}`,
    };
  });
  const later = day && !days.some(({ value }) => value === day);
  const nextDay = (hour: string) =>
    days.find(({ value }) => Date.parse(`${value}T${hour}`) > Date.now())!.value;
  const setTime = (next: string) => setStart(`${day || nextDay(next)}T${next}`);
  // An end time means nothing without a kickoff.
  const end = !start
    ? ""
    : duration === "custom"
      ? customEnd
      : duration > 0
        ? localDateTime(new Date(Date.parse(start) + duration * 60_000))
        : "";

  return (
    <>
      <fieldset className="play-group">
        <legend>{legends?.day ?? t("matchDate")}</legend>
        <div className="play-options play-options--rail play-when__days">
          {days.map(({ value, label, date }) => (
            <button
              key={value}
              type="button"
              className="play-option"
              aria-pressed={day === value}
              onClick={() => setStart(`${value}T${time || "19:00"}`)}
            >
              {label}
              {date ? <small>{date}</small> : null}
            </button>
          ))}
          <label className="play-option" data-selected={Boolean(later)}>
            {later ? dayOfMonth.format(new Date(`${day}T12:00`)) : t("pickDate")}
            <input
              type="date"
              aria-label={t("pickDate")}
              min={kickoffOnly ? undefined : days[0]!.value}
              value={day}
              onClick={(event) => event.currentTarget.showPicker?.()}
              onChange={(event) => {
                if (event.target.value) setStart(`${event.target.value}T${time || "19:00"}`);
              }}
            />
          </label>
        </div>
      </fieldset>
      <fieldset className="play-group">
        <legend>{legends?.time ?? t("kickoffTime")}</legend>
        <div className="play-options play-options--fit">
          {HOURS.map((hour) => (
            <button
              key={hour}
              type="button"
              className="play-option"
              aria-pressed={time === hour}
              onClick={() => setTime(hour)}
            >
              <bdi>{hour}</bdi>
            </button>
          ))}
        </div>
        <PlayTimeWheel value={time || "19:00"} active={active} onChange={setTime} />
        <input
          name="startsAt"
          type="datetime-local"
          className="play-hidden"
          aria-label={t("starts")}
          tabIndex={-1}
          required={!optional}
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </fieldset>
      {kickoffOnly ? null : (
        <fieldset className="play-group">
          <legend>{t("matchDuration")}</legend>
          <div className="play-options play-when__durations">
            {DURATIONS.map((option) => (
              <button
                key={option}
                type="button"
                className="play-option"
                aria-pressed={duration === option}
                // A second tap clears it: an end time stays optional.
                onClick={() => setDuration(duration === option ? 0 : option)}
              >
                {duration === option ? <CheckIcon /> : null}
                {minutes.format(option)}
              </button>
            ))}
            <button
              type="button"
              className="play-option"
              aria-pressed={duration === "custom"}
              onClick={() => {
                setCustomEnd(end);
                setDuration(duration === "custom" ? 0 : "custom");
              }}
            >
              {t("ends")}
            </button>
          </div>
          {duration === "custom" ? (
            <input
              type="datetime-local"
              className="play-input play-when__end"
              aria-label={t("ends")}
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
            />
          ) : end ? (
            <p className="play-when__end" role="status">
              <ClockIcon />
              {t("playEndsAt", {
                time: clock.format(new Date(end)),
                duration: minutes.format(duration),
              })}
            </p>
          ) : null}
          <input type="hidden" name="endsAt" value={end} />
        </fieldset>
      )}
    </>
  );
}
