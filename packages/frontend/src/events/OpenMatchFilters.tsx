import { useRef, useState } from "react";
import { FOOTBALL_FORMATS, footballFormatLabel, type FootballFormatInput } from "@hooma/contracts";
import type { OpenPlayCalendar } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { CalendarIcon } from "../ui/HoomaIcons";
import { PlayCalendarSheet } from "./PlayCalendarSheet";
import { usePlayKickoffClock } from "./usePlayKickoffClock";
import { localDayKey } from "./open-match-days";
import type { MatchFilters } from "./use-open-matches";

const STRIP_DAYS = 7;
const noGames: OpenPlayCalendar["items"] = [];

/** Seven days from today with confirmed game counts, then size, HOOMA and Show full. */
export function OpenMatchFilters({
  filters,
  calendar,
  onChange,
}: {
  filters: MatchFilters;
  calendar: OpenPlayCalendar | null;
  onChange: (next: MatchFilters) => void;
}) {
  const { t, language } = useHoomaTranslation("play");
  const [calendarOpen, setCalendarOpen] = useState(false);
  // Names stay known after a HOOMA drops out of the calendar, so the choice never goes blank.
  const names = useRef(new Map<string, string>());
  for (const item of calendar?.items ?? [])
    if (item.community) names.current.set(item.community.id, item.community.name);
  const communities = [...names.current].filter(
    ([id]) => id === filters.community || calendar?.items.some((item) => item.community?.id === id),
  );

  const items = calendar?.items ?? noGames;
  const now = usePlayKickoffClock(items);
  const matching = items.filter(
    (item) =>
      Date.parse(item.startsAt) > now &&
      (!filters.format || item.format === filters.format) &&
      (!filters.community || item.community?.id === filters.community),
  );
  const perDay = new Map<string, number>();
  for (const item of matching) {
    const key = localDayKey(item.startsAt);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  // A cut-off calendar knows nothing about the days past its last game.
  const lastKnown =
    calendar?.truncated && calendar.items.length
      ? localDayKey(calendar.items[calendar.items.length - 1]!.startsAt)
      : null;
  const today = new Date(now);
  const todayKey = localDayKey(today.toISOString());
  const count = new Intl.NumberFormat(language, { numberingSystem: "latn" });
  const gameCount = (key: string) =>
    !calendar || (calendar.truncated && (!lastKnown || key >= lastKnown))
      ? null
      : (perDay.get(key) ?? 0);
  const days = Array.from({ length: STRIP_DAYS }, (_, offset) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const key = localDayKey(date.toISOString());
    return {
      key,
      weekday: new Intl.DateTimeFormat(language, { weekday: "short" }).format(date),
      number: new Intl.DateTimeFormat(language, { day: "numeric" }).format(date),
      games: gameCount(key),
    };
  });

  return (
    <div className="play-finder">
      <div className="play-finder__days" role="group" aria-label={t("chooseDay")}>
        <button
          type="button"
          aria-pressed={!filters.day}
          onClick={() => onChange({ ...filters, day: null })}
        >
          <span>{t("allDays")}</span>
          {calendar && !calendar.truncated ? (
            <strong>{count.format(matching.length)}</strong>
          ) : null}
        </button>
        {days.map((day) => (
          <button
            key={day.key}
            type="button"
            aria-pressed={filters.day === day.key}
            aria-label={
              day.games
                ? `${day.weekday} ${day.number}, ${t("dayGames", { count: day.games })}`
                : `${day.weekday} ${day.number}`
            }
            onClick={() => onChange({ ...filters, day: day.key })}
          >
            <span>{day.weekday}</span>
            <strong>{day.number}</strong>
            {day.games ? (
              <span className="play-finder__count" aria-hidden="true" dir="ltr">
                {count.format(day.games)}
              </span>
            ) : null}
          </button>
        ))}
        <button
          type="button"
          className="play-finder__calendar"
          aria-label={t("chooseCalendarDate")}
          aria-haspopup="dialog"
          aria-expanded={calendarOpen}
          onClick={() => setCalendarOpen(true)}
        >
          <CalendarIcon aria-hidden="true" />
        </button>
      </div>
      {calendarOpen ? (
        <PlayCalendarSheet
          today={todayKey}
          selected={filters.day}
          gameCount={gameCount}
          onClose={() => setCalendarOpen(false)}
          onSelect={(day) => {
            onChange({ ...filters, day });
            setCalendarOpen(false);
          }}
        />
      ) : null}
      <div className="play-finder__choices">
        <select
          aria-label={t("gameSize")}
          value={filters.format ?? ""}
          onChange={(event) =>
            onChange({
              ...filters,
              format: (event.target.value || null) as FootballFormatInput | null,
            })
          }
        >
          <option value="">{t("allSizes")}</option>
          {FOOTBALL_FORMATS.map((format) => (
            <option key={format} value={format}>
              {footballFormatLabel(format)}
            </option>
          ))}
        </select>
        <select
          aria-label="HOOMA"
          value={filters.community ?? ""}
          onChange={(event) => onChange({ ...filters, community: event.target.value || null })}
        >
          <option value="">{t("allHoomas")}</option>
          {communities.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <button
          type="button"
          role="switch"
          aria-checked={filters.showFull}
          className="play-finder__switch"
          onClick={() => onChange({ ...filters, showFull: !filters.showFull })}
        >
          {t("showFull")}
          <i aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
