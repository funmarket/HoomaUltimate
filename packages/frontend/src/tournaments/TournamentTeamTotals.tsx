import { createContext, useContext, type ReactNode } from "react";
import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import type { TournamentViewerTeamStats } from "@hooma/contracts/tournaments";
import { useHoomaTranslation } from "@hooma/ui";

const matchCopyArabic: Readonly<Record<string, string>> = {
  "Match stats": "إحصائيات الماتش",
  "Live match stats": "إحصائيات الماتش المباشرة",
  "Statistics are not tracked for this fixture.": "ما تسجّلتش إحصائيات للماتش هذا.",
  "Not tracked": "ما تسجّلش",
  Goals: "الأهداف",
  Fouls: "الأخطاء",
  "Yellow cards": "الإنذارات",
  "Red cards": "البطاقات الحمراء",
  Substitutions: "التبديلات",
  Assists: "التمريرات الحاسمة",
  Appearances: "المشاركات",
  "Match events": "لقطات الماتش",
  "Match events are not tracked for this fixture.": "لقطات الماتش هذا ما تسجّلتش.",
  "No events recorded yet.": "ما تسجّلت حتى لقطة.",
  Goal: "هدف",
  Foul: "خطأ",
  Substitution: "تبديل",
  "Yellow card": "إنذار",
  "Red card": "بطاقة حمراء",
  Warning: "تنبيه",
  "Side not recorded": "الفريق ما تسجّلش",
  Statistic: "الإحصائية",
  Cards: "البطاقات",
  "Full match stats": "الإحصائيات الكل",
  "Full stats and events": "الإحصائيات واللقطات الكل",
};

const oncePerRevision = () => false;
const TeamTotalsContext = createContext<TournamentViewerTeamStats | null>(null);

function useMatchCopy() {
  const { language } = useHoomaTranslation();
  const isArabic = language === "ar";
  return {
    isArabic,
    labelFor: (label: string) => (isArabic ? (matchCopyArabic[label] ?? label) : label),
  };
}

/** The existing viewer-safe read serves both presentation modes and the full match history. */
export function TournamentTeamTotals({
  load,
  refreshKey,
  children,
}: {
  load: ((signal: AbortSignal) => Promise<TournamentViewerTeamStats>) | null;
  refreshKey: string;
  children: ReactNode;
}) {
  // The mounted Board already watches the server revision. Do not also poll totals.
  const stats = useVisibleSportingRead(load, oncePerRevision, refreshKey, true);
  return <TeamTotalsContext.Provider value={stats}>{children}</TeamTotalsContext.Provider>;
}

type TeamTotal = NonNullable<TournamentViewerTeamStats["home"]>;

export function TournamentBroadcastStats({
  homeName,
  awayName,
}: {
  homeName: string;
  awayName: string;
}) {
  const stats = useContext(TeamTotalsContext);
  const { isArabic, labelFor } = useMatchCopy();
  if (!stats?.tracked) return null;

  const { home, away } = stats;
  const rows = [
    { label: "Goals", keys: ["goals"] },
    { label: "Fouls", keys: ["fouls"] },
    { label: "Cards", keys: ["yellowCards", "redCards"] },
    { label: "Substitutions", keys: ["substitutions"] },
  ] as const;
  const reported = rows.filter(({ keys }) =>
    keys.some((key) => home?.[key] != null || away?.[key] != null),
  );
  if (!reported.length) return null;

  const renderValue = (team: TeamTotal | null, keys: readonly (keyof TeamTotal)[]) =>
    keys.length === 1 ? (
      (team?.[keys[0]!] ?? <span aria-label={labelFor("Not tracked")}>—</span>)
    ) : (
      <span className="tournaments-broadcast__cards">
        {keys.map((key) => {
          const value = team?.[key];
          if (value == null) return null;
          const yellow = key === "yellowCards";
          return (
            <span
              className="tournaments-broadcast__card"
              data-card={yellow ? "yellow" : "red"}
              key={key}
              aria-label={`${labelFor(yellow ? "Yellow cards" : "Red cards")}: ${value}`}
            >
              {value}
            </span>
          );
        })}
        {keys.every((key) => team?.[key] == null) ? (
          <span aria-label={labelFor("Not tracked")}>—</span>
        ) : null}
      </span>
    );

  return (
    <table
      className="tournaments-broadcast"
      dir="ltr"
      aria-label={labelFor(stats.live ? "Live match stats" : "Match stats")}
    >
      <thead>
        <tr>
          <th scope="col">
            <bdi>{homeName}</bdi>
          </th>
          <th scope="col" aria-label={labelFor("Statistic")} />
          <th scope="col">
            <bdi>{awayName}</bdi>
          </th>
        </tr>
      </thead>
      <tbody>
        {reported.map(({ label, keys }) => (
          <tr key={label}>
            <td>{renderValue(home, keys)}</td>
            <th scope="row" dir={isArabic ? "rtl" : "ltr"}>
              {labelFor(label)}
            </th>
            <td>{renderValue(away, keys)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TournamentTeamTotalsDetails({
  homeName,
  awayName,
  completed,
  showEvents,
}: {
  homeName: string;
  awayName: string;
  completed: boolean;
  showEvents: boolean;
}) {
  const stats = useContext(TeamTotalsContext);
  const { isArabic, labelFor } = useMatchCopy();
  if (!stats) return null;
  if (!stats.tracked && !completed) return null;
  if (!stats.tracked) {
    return (
      <section className="tournaments-team-totals" aria-label={labelFor("Match stats")} dir="ltr">
        <h3 dir={isArabic ? "rtl" : "ltr"}>{labelFor("Match stats")}</h3>
        <p className="muted" dir={isArabic ? "rtl" : "ltr"}>
          {labelFor("Statistics are not tracked for this fixture.")}
        </p>
      </section>
    );
  }
  const rows: Array<[string, number | null, number | null]> = [
    ["Goals", stats.home?.goals ?? null, stats.away?.goals ?? null],
    ["Fouls", stats.home?.fouls ?? null, stats.away?.fouls ?? null],
    ["Yellow cards", stats.home?.yellowCards ?? null, stats.away?.yellowCards ?? null],
    ["Red cards", stats.home?.redCards ?? null, stats.away?.redCards ?? null],
    ["Substitutions", stats.home?.substitutions ?? null, stats.away?.substitutions ?? null],
    ["Assists", stats.home?.assists ?? null, stats.away?.assists ?? null],
    ["Appearances", stats.home?.appearances ?? null, stats.away?.appearances ?? null],
  ];
  const value = (count: number | null) => (count === null ? labelFor("Not tracked") : count);
  return (
    <details className="tournaments-team-totals" dir="ltr">
      <summary dir={isArabic ? "rtl" : "ltr"}>
        {labelFor(showEvents ? "Full stats and events" : "Full match stats")}
      </summary>
      <table>
        <caption className="tournaments-team-totals__caption">
          {labelFor("Full match stats")}
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="tournaments-team-totals__side">{homeName}</span>
            </th>
            <th scope="col" aria-label={labelFor("Statistic")} />
            <th scope="col">
              <span className="tournaments-team-totals__side">{awayName}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, home, away]) => (
            <tr key={label}>
              <td className="tournaments-team-totals__value">{value(home)}</td>
              <th
                scope="row"
                className="tournaments-team-totals__label"
                dir={isArabic ? "rtl" : "ltr"}
              >
                {labelFor(label)}
              </th>
              <td className="tournaments-team-totals__value">{value(away)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {showEvents ? (
        <section aria-label={labelFor("Match events")} className="tournaments-team-events">
          <h3 dir={isArabic ? "rtl" : "ltr"}>{labelFor("Match events")}</h3>
          {stats.events == null ? (
            <p className="muted" dir={isArabic ? "rtl" : "ltr"}>
              {labelFor("Match events are not tracked for this fixture.")}
            </p>
          ) : stats.events.length === 0 ? (
            <p className="muted" dir={isArabic ? "rtl" : "ltr"}>
              {labelFor("No events recorded yet.")}
            </p>
          ) : (
            <ol>
              {stats.events.map((event) => (
                <li key={event.id}>
                  <span>{Math.floor(event.clockSeconds / 60)}′</span>
                  <span>
                    {labelFor(
                      event.kind === "GOAL"
                        ? "Goal"
                        : event.kind === "FOUL"
                          ? "Foul"
                          : event.kind === "SUB"
                            ? "Substitution"
                            : event.cardKind === "YELLOW"
                              ? "Yellow card"
                              : event.cardKind === "RED"
                                ? "Red card"
                                : "Warning",
                    )}
                  </span>
                  <bdi>
                    {event.side === "HOME"
                      ? homeName
                      : event.side === "AWAY"
                        ? awayName
                        : labelFor("Side not recorded")}
                  </bdi>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </details>
  );
}
