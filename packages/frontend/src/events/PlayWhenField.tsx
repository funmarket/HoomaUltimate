import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";

const HOURS = ["17:00", "18:00", "19:00", "20:00", "21:00"];
const pad = (value: number) => String(value).padStart(2, "0");
const localDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** One tap for the day and one for the hour; the native inputs stay for any other time. */
export function PlayWhenField({
  defaultStart,
  defaultEnd,
}: {
  readonly defaultStart: string;
  readonly defaultEnd: string;
}) {
  const { t, language } = useHoomaTranslation("play");
  const [start, setStart] = useState(defaultStart);
  const [day = "", time = ""] = start.split("T");
  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short", day: "numeric" });
  const days = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return {
      value: localDate(date),
      label: offset < 2 ? relative.format(offset, "day") : weekday.format(date),
    };
  });
  const nextDay = (hour: string) =>
    days.find(({ value }) => Date.parse(`${value}T${hour}`) > Date.now())!.value;

  return (
    <fieldset className="play-create__group">
      <legend>{t("starts")}</legend>
      <div className="play-create__rail play-create__rail--days">
        {days.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className="play-create__chip"
            aria-pressed={day === value}
            onClick={() => setStart(`${value}T${time || "19:00"}`)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="play-create__rail">
        {HOURS.map((hour) => (
          <button
            key={hour}
            type="button"
            className="play-create__chip"
            aria-pressed={time === hour}
            data-advance
            onClick={() => setStart(`${day || nextDay(hour)}T${hour}`)}
          >
            <bdi>{hour}</bdi>
          </button>
        ))}
      </div>
      <input
        name="startsAt"
        type="datetime-local"
        className="hooma-touch-input"
        aria-label={t("starts")}
        required
        value={start}
        onChange={(event) => setStart(event.target.value)}
      />
      <details className="play-create__inline-more" open={Boolean(defaultEnd)}>
        <summary>{t("ends")}</summary>
        <input
          name="endsAt"
          type="datetime-local"
          className="hooma-touch-input"
          aria-label={t("ends")}
          defaultValue={defaultEnd}
        />
      </details>
    </fieldset>
  );
}
