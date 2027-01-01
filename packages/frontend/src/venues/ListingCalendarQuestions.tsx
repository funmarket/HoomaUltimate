import type { VenueListingInput, VenueResource, VenueSchedule } from "@hooma/contracts/venues";
import { CalendarDays, CalendarClock, Clock, Sun } from "lucide-react";
import { useState } from "react";
import { VenueStep } from "./VenueGuide";
import { VenueAnswer } from "./VenueAnswer";
import { venueWeekdays } from "./venue-catalogue";
import { useVenuesText } from "./use-venues-text";
import type { ListingChange } from "./ListingCapabilities";

const usualHours = { startMinute: 480, endMinute: 1200 };
export function defaultVenueSchedule(resourceId: string): VenueSchedule[] {
  return venueWeekdays.map((_, weekday) => ({ resourceId, weekday, ...usualHours }));
}
function formatTime(minute: number) {
  return (
    String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0")
  );
}
function Hours({
  start,
  end,
  onChange,
}: {
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
}) {
  const { t } = useVenuesText();
  return (
    <div className="venue-prototype-pair">
      <label className="venue-prototype-field">
        {t("opens")}
        <input
          type="time"
          required
          value={formatTime(start)}
          onChange={(e) => {
            const [h, m] = e.currentTarget.value.split(":").map(Number);
            if (h !== undefined && m !== undefined && Number.isFinite(h + m))
              onChange(h * 60 + m, end);
          }}
        />
      </label>
      <label className="venue-prototype-field">
        {t("closes")}
        <input
          type="time"
          required
          value={formatTime(end === 1440 ? 0 : end)}
          onChange={(e) => {
            const [h, m] = e.currentTarget.value.split(":").map(Number);
            if (h !== undefined && m !== undefined && Number.isFinite(h + m))
              onChange(start, h * 60 + m || 1440);
          }}
        />
      </label>
      <input
        className="venues-validity"
        aria-label={t("hoursQuestion")}
        required
        value={end > start ? "valid" : ""}
        onChange={() => undefined}
        tabIndex={-1}
      />
    </div>
  );
}
type Choices = { varied: number[]; usual: { startMinute: number; endMinute: number } };
/** One independent set of opening questions per canonical resource. Schedule rows are the only
 * persisted calendar state; the temporary varied-day selection only controls question visibility. */
export function useListingCalendarQuestions(draft: VenueListingInput, update: ListingChange) {
  const { t } = useVenuesText();
  const [choices, setChoices] = useState<Record<string, Choices>>({});
  const [seasonChoice, setSeasonChoice] = useState<boolean | null>(null);
  const [closureChoice, setClosureChoice] = useState<boolean | null>(null);
  const section = t("sectionOperating");
  const result = [];
  function rowsFor(resource: VenueResource) {
    return draft.schedules.filter((row) => row.resourceId === resource.id);
  }
  function changeRows(resource: VenueResource, rows: VenueSchedule[]) {
    update({
      schedules: [...draft.schedules.filter((row) => row.resourceId !== resource.id), ...rows].sort(
        (a, b) => a.resourceId.localeCompare(b.resourceId) || a.weekday - b.weekday,
      ),
    });
  }
  for (const resource of draft.resources) {
    const rows = rowsFor(resource);
    const first = rows[0] ?? usualHours;
    const ui = choices[resource.id] ?? {
      usual: { startMinute: first.startMinute, endMinute: first.endMinute },
      varied: rows
        .filter((row) => row.startMinute !== first.startMinute || row.endMinute !== first.endMinute)
        .map((row) => row.weekday),
    };
    const days = rows.map((row) => row.weekday);
    const suffix = draft.resources.length > 1 ? " · " + resource.name : "";
    const key = (name: string) => name + "-" + resource.id;
    function setUi(next: Choices) {
      setChoices((old) => ({ ...old, [resource.id]: next }));
    }
    result.push(
      <VenueStep
        key={key("days")}
        id={key("days")}
        answer={days.map((day) => t(venueWeekdays[day]!)).join(" · ")}
        title={t("openDaysQuestion") + suffix}
        section={section}
        contextIcon={<CalendarDays size={19} />}
      >
        <div className="venue-guide-choices">
          {venueWeekdays.map((day, i) => (
            <VenueAnswer
              key={day}
              selected={days.includes(i)}
              onClick={() => {
                if (days.includes(i))
                  changeRows(
                    resource,
                    rows.filter((row) => row.weekday !== i),
                  );
                else
                  changeRows(resource, [
                    ...rows,
                    {
                      resourceId: resource.id,
                      weekday: i,
                      ...ui.usual,
                      ...(rows[0]?.fromDate ? { fromDate: rows[0].fromDate } : {}),
                      ...(rows[0]?.throughDate ? { throughDate: rows[0].throughDate } : {}),
                    },
                  ]);
              }}
            >
              {t(day)}
            </VenueAnswer>
          ))}
        </div>
        <input
          className="venues-validity"
          required
          aria-label={t("openDaysQuestion")}
          value={days.length ? "valid" : ""}
          tabIndex={-1}
          onChange={() => undefined}
        />
      </VenueStep>,
    );
    result.push(
      <VenueStep
        key={key("hours")}
        id={key("hours")}
        answer={formatTime(ui.usual.startMinute) + " – " + formatTime(ui.usual.endMinute)}
        title={t("hoursQuestion") + suffix}
        section={section}
        contextIcon={<Clock size={19} />}
      >
        <Hours
          start={ui.usual.startMinute}
          end={ui.usual.endMinute}
          onChange={(startMinute, endMinute) => {
            const usual = { startMinute, endMinute };
            setUi({ ...ui, usual });
            changeRows(
              resource,
              rows.map((row) => (ui.varied.includes(row.weekday) ? row : { ...row, ...usual })),
            );
          }}
        />
      </VenueStep>,
    );
    result.push(
      <VenueStep
        key={key("vary")}
        id={key("vary")}
        answer={ui.varied
          .filter((day) => days.includes(day))
          .map((day) => t(venueWeekdays[day]!))
          .join(" · ")}
        title={t("varyHoursQuestion") + suffix}
        section={section}
        contextIcon={<CalendarClock size={19} />}
      >
        <p className="venue-prototype-note">{t("varyHoursNote")}</p>
        <div className="venue-guide-choices">
          {venueWeekdays.map((day, i) =>
            days.includes(i) ? (
              <VenueAnswer
                key={day}
                selected={ui.varied.includes(i)}
                onClick={() => {
                  const picked = ui.varied.includes(i);
                  setUi({
                    ...ui,
                    varied: picked ? ui.varied.filter((value) => value !== i) : [...ui.varied, i],
                  });
                  if (picked)
                    changeRows(
                      resource,
                      rows.map((row) => (row.weekday === i ? { ...row, ...ui.usual } : row)),
                    );
                }}
              >
                {t(day)}
              </VenueAnswer>
            ) : null,
          )}
        </div>
      </VenueStep>,
    );
    for (const row of rows.filter((row) => ui.varied.includes(row.weekday)))
      result.push(
        <VenueStep
          key={key("day-" + row.weekday)}
          id={key("day-" + row.weekday)}
          answer={formatTime(row.startMinute) + " – " + formatTime(row.endMinute)}
          title={t("dayHoursQuestion", { day: t(venueWeekdays[row.weekday]!) }) + suffix}
          section={section}
          contextIcon={<Clock size={19} />}
        >
          <Hours
            start={row.startMinute}
            end={row.endMinute}
            onChange={(startMinute, endMinute) =>
              changeRows(
                resource,
                rows.map((item) =>
                  item.weekday === row.weekday ? { ...item, startMinute, endMinute } : item,
                ),
              )
            }
          />
        </VenueStep>,
      );
  }
  const season = seasonChoice ?? draft.schedules.some((row) => row.fromDate || row.throughDate);
  const closure = closureChoice ?? draft.blackoutDates.length > 0;
  const weather = draft.attributes["weather-dependent"] === true;
  result.push(
    <VenueStep
      key="closures"
      id="closures"
      answer={[
        season ? t("seasonalOpening") : "",
        closure ? t("holidayMaintenance") : "",
        weather ? t("weatherDependent") : "",
      ]
        .filter(Boolean)
        .join(" · ")}
      title={t("exceptionsQuestion")}
      section={section}
      contextIcon={<Sun size={19} />}
    >
      <div className="venue-guide-choices">
        <VenueAnswer
          selected={season}
          onClick={() => {
            setSeasonChoice(!season);
            if (season)
              update({
                schedules: draft.schedules.map((row) => ({
                  ...row,
                  fromDate: undefined,
                  throughDate: undefined,
                })),
              });
          }}
        >
          {t("seasonalOpening")}
        </VenueAnswer>
        <VenueAnswer
          selected={closure}
          onClick={() => {
            setClosureChoice(!closure);
            if (closure) update({ blackoutDates: [] });
          }}
        >
          {t("holidayMaintenance")}
        </VenueAnswer>
        <VenueAnswer
          selected={weather}
          onClick={() =>
            update({ attributes: { ...draft.attributes, "weather-dependent": !weather } })
          }
        >
          {t("weatherDependent")}
        </VenueAnswer>
      </div>
    </VenueStep>,
  );
  if (season)
    for (const [field, label] of [
      ["fromDate", "seasonStartQuestion"],
      ["throughDate", "seasonEndQuestion"],
    ] as const)
      result.push(
        <VenueStep
          key={field}
          id={field}
          answer={draft.schedules[0]?.[field] ?? ""}
          title={t(label)}
          section={section}
          contextIcon={<CalendarDays size={19} />}
        >
          <label className="venue-prototype-field">
            <input
              aria-label={t(label)}
              type="date"
              required
              min={field === "throughDate" ? draft.schedules[0]?.fromDate : undefined}
              value={draft.schedules[0]?.[field] ?? ""}
              onChange={(e) =>
                update({
                  schedules: draft.schedules.map((row) => ({
                    ...row,
                    [field]: e.currentTarget.value || undefined,
                  })),
                })
              }
            />
          </label>
        </VenueStep>,
      );
  if (closure)
    result.push(
      <VenueStep
        key="blackout"
        id="blackout"
        answer={draft.blackoutDates.join(" · ")}
        title={t("closedDateQuestion")}
        section={section}
        contextIcon={<CalendarDays size={19} />}
      >
        <label className="venue-prototype-field">
          <input
            aria-label={t("closedDateQuestion")}
            type="date"
            required
            value={draft.blackoutDates[0] ?? ""}
            onChange={(e) =>
              update({
                blackoutDates: [e.currentTarget.value, ...draft.blackoutDates.slice(1)].filter(
                  Boolean,
                ),
              })
            }
          />
        </label>
        {draft.blackoutDates.slice(1).map((date) => (
          <p key={date}>{date}</p>
        ))}
      </VenueStep>,
    );
  return result;
}
