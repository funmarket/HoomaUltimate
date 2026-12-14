import { useEffect, useState } from "react";
import type { TournamentTeamFacts } from "@hooma/contracts/tournaments";
import { teamTotals } from "./team-totals";

/**
 * Team totals of one completed fixture, from its official confirmed facts. An untracked fixture says so plainly:
 * nothing is shown as zero that was never recorded. The panel stays hidden for a viewer the server does not
 * authorize (the organizer and the fixture's coaches see it), so a refusal is not an error for anyone else.
 */
export function TournamentTeamTotals({
  load,
  homeEntryId,
  awayEntryId,
  homeName,
  awayName,
}: {
  load: (signal: AbortSignal) => Promise<TournamentTeamFacts>;
  homeEntryId: string | null;
  awayEntryId: string | null;
  homeName: string;
  awayName: string;
}) {
  const [facts, setFacts] = useState<TournamentTeamFacts | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then(setFacts)
      .catch(() => {
        // Not authorized, or the read failed: the statistics are not shown to this viewer.
        if (!controller.signal.aborted) setHidden(true);
      });
    return () => controller.abort();
  }, [load]);

  if (hidden) return null;
  if (!facts) return null;
  if (!facts.tracked) {
    return (
      <section className="tournaments-team-totals" aria-label="Team statistics">
        <p className="muted">Statistics are not tracked for this fixture.</p>
      </section>
    );
  }
  const home = teamTotals(facts, homeEntryId);
  const away = teamTotals(facts, awayEntryId);
  const rows: Array<[string, number, number]> = [
    ["Appearances", home.appearances, away.appearances],
    ["Goals", home.goals, away.goals],
    ["Yellow cards", home.yellowCards, away.yellowCards],
    ["Red cards", home.redCards, away.redCards],
    ["Fouls", home.fouls, away.fouls],
  ];
  return (
    <section className="tournaments-team-totals" aria-label="Team statistics">
      <table>
        <caption className="tournaments-team-totals__caption">Team statistics</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="tournaments-team-totals__side">{homeName}</span>
            </th>
            <th scope="col" aria-label="Statistic" />
            <th scope="col">
              <span className="tournaments-team-totals__side">{awayName}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, homeValue, awayValue]) => (
            <tr key={label}>
              <td className="tournaments-team-totals__value">{homeValue}</td>
              <th scope="row" className="tournaments-team-totals__label">
                {label}
              </th>
              <td className="tournaments-team-totals__value">{awayValue}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
