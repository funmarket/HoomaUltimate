import { useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi, type TeamGameListItem } from "./team-game-api";
import { friendlyDate } from "./team-format";
import { useTeamsText } from "./use-teams-text";

function title(game: TeamGameListItem): string {
  return game.kind === "INTERNAL"
    ? `${game.homeTeam.name} (internal game)`
    : `${game.homeTeam.name} vs ${game.awayTeam.name}`;
}

/** Match summaries for people who can view the Team; hidden for everyone else. */
export function TeamGamesPanel({ teamId }: { readonly teamId: string }) {
  const t = useTeamsText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [games, setGames] = useState<TeamGameListItem[] | null>(null);

  useEffect(() => {
    let current = true;
    api
      .teamGames(teamId)
      .then((result) => current && setGames(result.games))
      // Not visible to this viewer (404) or unavailable: the section simply stays hidden.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, teamId]);

  if (!games?.length) return null;
  return (
    <section className="panel" aria-label="Team games">
      <span className="eyebrow">MATCHES</span>
      <h2>Games</h2>
      <div className="list">
        {games.map((game) => {
          const location = game.place?.name || game.venueName || game.address;
          return (
            <a
              className="list-row"
              key={game.id}
              href={`/teams/games/${encodeURIComponent(game.id)}`}
            >
              <div className="team-player-identity">
                <strong>{title(game)}</strong>
                <small>
                  {game.scheduledAt ? friendlyDate(game.scheduledAt) : "Time to be agreed"}
                  {location ? ` · ${location}` : ""}
                </small>
              </div>
              {game.unofficialScore ? (
                <span>
                  <strong>
                    {game.unofficialScore.home} : {game.unofficialScore.away}
                  </strong>
                  <br />
                  {t("gameUnofficialResult")}
                </span>
              ) : (
                <span className="chip">{game.status}</span>
              )}
            </a>
          );
        })}
      </div>
    </section>
  );
}
