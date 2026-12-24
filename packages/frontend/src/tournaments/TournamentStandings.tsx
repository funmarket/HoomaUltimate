import { TeamBadge } from "@hooma/ui";
import type { TournamentDetail, TournamentStanding } from "@hooma/contracts/tournaments";
import { useTeamsText } from "../teams/use-teams-text";
import "./tournament-table.css";

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/**
 * The League table, derived from official results only. One header, one row per team on one quiet
 * surface, where only the crests bring colour; the full record opens behind the row. Teams level on points, goal difference and goals scored
 * share a rank, marked "=", and nobody is marked as leader until the rules separate the top place.
 */
export function TournamentStandings({
  standings,
  entries,
}: {
  standings: readonly TournamentStanding[];
  entries: TournamentDetail["entries"];
}) {
  const t = useTeamsText();
  if (standings.length === 0) return <p className="muted">{t("tableEmpty")}</p>;
  const teams = new Map(entries.map((entry) => [entry.id, entry.team]));
  const sharedRank = (rank: number) => standings.filter((row) => row.rank === rank).length > 1;
  const columns = [
    { key: "played", short: t("playedShort"), long: t("played") },
    { key: "won", short: t("wonShort"), long: t("won") },
    { key: "drawn", short: t("drawnShort"), long: t("drawn") },
    { key: "lost", short: t("lostShort"), long: t("lost") },
    { key: "goalDifference", short: t("goalDifferenceShort"), long: t("goalDifference") },
    { key: "points", short: t("pointsShort"), long: t("points") },
  ] as const;
  const record = [
    { key: "won", label: t("won") },
    { key: "drawn", label: t("drawn") },
    { key: "lost", label: t("lost") },
    { key: "goalsFor", label: t("goalsFor") },
    { key: "goalsAgainst", label: t("goalsAgainst") },
  ] as const;
  return (
    <section className="tournament-table" aria-label={t("table")}>
      {/* Every figure below carries its own name, so the header is for the eye only. */}
      <div className="tournament-table__head" aria-hidden="true">
        <span className="tournament-table__team">{t("tableTeam")}</span>
        {columns.map(({ key, short, long }) => (
          <abbr key={key} data-figure={key} title={long}>
            {short}
          </abbr>
        ))}
      </div>
      <ol>
        {standings.map((row) => {
          const team = teams.get(row.entryId);
          const name = team?.name ?? t("unavailableTeam");
          const shared = sharedRank(row.rank);
          return (
            <li key={row.entryId} data-leader={(row.rank === 1 && !shared) || undefined}>
              <details>
                <summary>
                  <span className="tournament-table__rank">
                    {shared ? "=" : ""}
                    {row.rank}
                  </span>
                  <TeamBadge
                    name={name}
                    src={team?.badgeUrl ?? null}
                    className="tournament-table__crest"
                  />
                  <strong className="tournament-table__name" dir="auto">
                    {name}
                  </strong>
                  {columns.map(({ key, long }) => (
                    <span key={key} className="tournament-table__figure" data-figure={key}>
                      <small>{long} </small>
                      <bdi>{key === "goalDifference" ? signed(row[key]) : row[key]}</bdi>
                    </span>
                  ))}
                </summary>
                <dl className="tournament-table__record">
                  {record.map(({ key, label }) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>{row[key]}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
