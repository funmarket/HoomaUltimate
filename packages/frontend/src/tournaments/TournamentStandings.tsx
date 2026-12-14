import { TeamBadge } from "@hooma/ui";
import type { TournamentDetail, TournamentStanding } from "@hooma/contracts/tournaments";

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/**
 * The League table, derived from official results only. Each row shows the rank, crest, team, played, goal
 * difference and points; the full record opens behind the row. Teams level on points, goal difference and goals
 * scored share a rank, marked "=", and no champion is shown until the rules separate the top place.
 */
export function TournamentStandings({
  standings,
  entries,
}: {
  standings: readonly TournamentStanding[];
  entries: TournamentDetail["entries"];
}) {
  if (standings.length === 0) {
    return <p className="muted">The table appears once the first result is recorded.</p>;
  }
  const teams = new Map(entries.map((entry) => [entry.id, entry.team]));
  const sharedRank = (rank: number) => standings.filter((row) => row.rank === rank).length > 1;
  return (
    <section className="tournaments-standings" aria-label="League table">
      <ol className="tournaments-standings__rows">
        {standings.map((row) => {
          const team = teams.get(row.entryId);
          const name = team?.name ?? "Unavailable team";
          return (
            <li key={row.entryId} className="tournaments-standings__row">
              <details>
                <summary>
                  <span className="tournaments-standings__rank">
                    {sharedRank(row.rank) ? "=" : ""}
                    {row.rank}
                  </span>
                  <TeamBadge
                    name={name}
                    src={team?.badgeUrl ?? null}
                    className="tournaments-standings__crest"
                  />
                  <strong className="tournaments-standings__name">{name}</strong>
                  <span className="tournaments-standings__figures">
                    <span>
                      <abbr title="Played">P</abbr>
                      <b>{row.played}</b>
                    </span>
                    <span>
                      <abbr title="Won">W</abbr>
                      <b>{row.won}</b>
                    </span>
                    <span>
                      <abbr title="Lost">L</abbr>
                      <b>{row.lost}</b>
                    </span>
                    <span>
                      <abbr title="Goal difference">GD</abbr>
                      <b>{signed(row.goalDifference)}</b>
                    </span>
                    <span className="tournaments-standings__points">
                      <abbr title="Points">Pts</abbr>
                      <b>{row.points}</b>
                    </span>
                  </span>
                </summary>
                <dl className="tournaments-standings__record">
                  <div>
                    <dt>Won</dt>
                    <dd>{row.won}</dd>
                  </div>
                  <div>
                    <dt>Drawn</dt>
                    <dd>{row.drawn}</dd>
                  </div>
                  <div>
                    <dt>Lost</dt>
                    <dd>{row.lost}</dd>
                  </div>
                  <div>
                    <dt>For</dt>
                    <dd>{row.goalsFor}</dd>
                  </div>
                  <div>
                    <dt>Against</dt>
                    <dd>{row.goalsAgainst}</dd>
                  </div>
                </dl>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
