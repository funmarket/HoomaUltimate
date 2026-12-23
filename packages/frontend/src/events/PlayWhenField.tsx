import { useHoomaTranslation } from "@hooma/ui";
import { useRef, useState } from "react";
import { ClockIcon } from "./PlayIcons";
import { PlayTimeWheel } from "./PlayTimeWheel";

const HOURS = ["19:00", "20:00", "21:00", "22:00"];
const DURATIONS = [60, 90, 120];
const DEFAULT_DURATION = 90;
const pad = (value: number) => String(value).padStart(2, "0");
const localDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const localDateTime = (date: Date) =>
  `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const minutesBetween = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 60_000);

/** Day, kickoff and duration by tap. The native datetime value behind them is what the form sends. */
export function PlayWhenField({
  defaultStart,
  defaultEnd,
  active = true,
}: {
  readonly defaultStart: string;
  readonly defaultEnd: string;
  /** Whether the screen is shown; the wheel can only be positioned then. */
  readonly active?: boolean;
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
  const calendar = useRef<HTMLInputElement>(null);
  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  const dayOfMonth = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const clock = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" });
  const minutes = new Intl.NumberFormat(language, { style: "unit", unit: "minute" });
  const days = Array.from({ length: 4 }, (_, offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return {
      value: localDate(date),
      label: offset < 2 ? relative.format(offset, "day") : weekday.format(date),
      // Tomorrow says enough on its own.
      date: offset === 1 ? "" : dayOfMonth.format(date),
    };
  });
  const later = day && !days.some(({ value }) => value === day);
  const nextDay = (hour: string) =>
    days.find(({ value }) => Date.parse(`${value}T${hour}`) > Date.now())!.value;
  const setTime = (next: string) => setStart(`${day || nextDay(next)}T${next}`);
  const end =
    duration === "custom"
      ? customEnd
      : start && duration > 0
        ? localDateTime(new Date(Date.parse(start) + duration * 60_000))
        : "";

  return (
    <div className="play-when">
      <fieldset className="play-create__group">
        <legend>{t("matchDate")}</legend>
        <div className="play-when__days">
          {days.map(({ value, label, date }) => (
            <button
              key={value}
              type="button"
              className="play-create__chip"
              aria-pressed={day === value}
              onClick={() => setStart(`${value}T${time || "19:00"}`)}
            >
              <strong>{label}</strong>
              {date ? <small>{date}</small> : null}
            </button>
          ))}
          <span className="play-when__calendar">
            <button
              type="button"
              className="play-create__chip"
              aria-pressed={Boolean(later)}
              aria-label={t("pickDate")}
              onClick={() => calendar.current?.showPicker?.()}
            >
              <strong>{later ? dayOfMonth.format(new Date(`${day}T12:00`)) : t("pickDate")}</strong>
            </button>
            <input
              ref={calendar}
              type="date"
              aria-label={t("pickDate")}
              min={days[0]!.value}
              value={day}
              onChange={(event) => {
                if (event.target.value) setStart(`${event.target.value}T${time || "19:00"}`);
              }}
            />
          </span>
        </div>
      </fieldset>
      <fieldset className="play-create__group">
        <legend>{t("kickoffTime")}</legend>
        <div className="play-when__hours">
          {HOURS.map((hour) => (
            <button
              key={hour}
              type="button"
              className="play-create__chip"
              aria-pressed={time === hour}
              onClick={() => setTime(hour)}
            >
              <bdi>{hour}</bdi>
            </button>
          ))}
        </div>
        <PlayTimeWheel
          value={time || "19:00"}
          active={active}
          chosen={Boolean(time)}
          onChange={setTime}
        />
        <input
          name="startsAt"
          type="datetime-local"
          className="play-when__value"
          aria-label={t("starts")}
          tabIndex={-1}
          required
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </fieldset>
      <fieldset className="play-create__group">
        <legend>{t("matchDuration")}</legend>
        <div className="play-when__durations">
          {DURATIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={duration === option}
              // A second tap clears it: an end time stays optional.
              onClick={() => setDuration(duration === option ? 0 : option)}
            >
              {duration === option ? <span aria-hidden="true">✓ </span> : null}
              {minutes.format(option)}
            </button>
          ))}
          <button
            type="button"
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
            className="hooma-touch-input"
            aria-label={t("ends")}
            value={customEnd}
            onChange={(event) => setCustomEnd(event.target.value)}
          />
        ) : end ? (
          <p className="play-when__summary" role="status">
            <ClockIcon />
            {t("playEndsAt", {
              time: clock.format(new Date(end)),
              duration: minutes.format(duration),
            })}
          </p>
        ) : null}
        <input type="hidden" name="endsAt" value={end} />
      </fieldset>
    </div>
  );
}
