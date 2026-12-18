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
};

const trackMatch = (stats: TournamentViewerTeamStats) => stats.live;

/** Viewer-safe team aggregates from canonical server facts; null metrics are explicitly shown as untracked. */
export function TournamentTeamTotals({
  load,
  homeName,
  awayName,
  completed,
  showEvents = true,
}: {
  load: (signal: AbortSignal) => Promise<TournamentViewerTeamStats>;
  homeName: string;
  awayName: string;
  completed: boolean;
  showEvents?: boolean;
}) {
  const stats = useVisibleSportingRead(load, trackMatch);
  const { language } = useHoomaTranslation();
  const isArabic = language === "ar";
  const labelFor = (label: string) => (isArabic ? (matchCopyArabic[label] ?? label) : label);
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
    <section className="tournaments-team-totals" aria-label={labelFor("Match stats")} dir="ltr">
      <table>
        <caption className="tournaments-team-totals__caption">
          {labelFor(stats.live ? "Live match stats" : "Match stats")}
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
    </section>
  );
}
