import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import type { TournamentViewerTeamStats } from "@hooma/contracts/tournaments";

const trackMatch = (stats: TournamentViewerTeamStats) => stats.live;

/** Viewer-safe team aggregates from canonical server facts; null metrics are explicitly shown as untracked. */
export function TournamentTeamTotals({
  load,
  homeName,
  awayName,
  completed,
}: {
  load: (signal: AbortSignal) => Promise<TournamentViewerTeamStats>;
  homeName: string;
  awayName: string;
  completed: boolean;
}) {
  const stats = useVisibleSportingRead(load, trackMatch);
  if (!stats) return null;
  if (!stats.tracked && !completed) return null;
  if (!stats.tracked) {
    return (
      <section className="tournaments-team-totals" aria-label="Match stats">
        <h3>Match stats</h3>
        <p className="muted">Statistics are not tracked for this fixture.</p>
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
  const value = (count: number | null) => count === null ? "Not tracked" : count;
  return (
    <section className="tournaments-team-totals" aria-label="Match stats">
      <table>
        <caption className="tournaments-team-totals__caption">
          {stats.live ? "Live match stats" : "Match stats"}
        </caption>
        <thead>
          <tr>
            <th scope="col"><span className="tournaments-team-totals__side">{homeName}</span></th>
            <th scope="col" aria-label="Statistic" />
            <th scope="col"><span className="tournaments-team-totals__side">{awayName}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, home, away]) => (
            <tr key={label}>
              <td className="tournaments-team-totals__value">{value(home)}</td>
              <th scope="row" className="tournaments-team-totals__label">{label}</th>
              <td className="tournaments-team-totals__value">{value(away)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
