import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TeamMatchCard } from "@hooma/ui/team";
import type {
  TournamentCoachingBoard,
  TournamentCoachingFixture,
  TournamentTeamHistory,
} from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { createTournamentsApi } from "./api";
import { fixtureRoundLabel, formatKickoff, statusLabel } from "./tournament-format";
import "./tournaments.css";

type Side = { id: string; name: string; badgeUrl: string | null };

function scoreText(fixture: TournamentCoachingFixture): string {
  if (fixture.scoreFor === null || fixture.scoreAgainst === null) return "";
  const score = `${fixture.scoreFor}–${fixture.scoreAgainst}`;
  return fixture.penaltiesFor !== null && fixture.penaltiesAgainst !== null
    ? `${score} (pens ${fixture.penaltiesFor}–${fixture.penaltiesAgainst})`
    : score;
}

/**
 * A coach's board for one accepted entry. Every line is an official Tournament fact, read from the server; the
 * server decides who may open it, so the page never infers authority from the route or from a viewer's role.
 */
export function TournamentCoachingBoardPage({
  tournamentId,
  entryId,
}: {
  tournamentId: string;
  entryId: string;
}) {
  const navigate = useNavigate();
  const { transport, protectedError } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [board, setBoard] = useState<TournamentCoachingBoard | null>(null);
  const [error, setError] = useState("");
  const [archive, setArchive] = useState<TournamentTeamHistory | null>(null);
  const [archiveError, setArchiveError] = useState("");
  const teamId = board?.entry.team?.id ?? null;

  useEffect(() => {
    const controller = new AbortController();
    setBoard(null);
    setError("");
    tournaments.coachingBoard(tournamentId, entryId, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setBoard(next);
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setError(protectedError(reason, "The coaching board could not be loaded"));
      },
    );
    return () => controller.abort();
  }, [tournaments, tournamentId, entryId, protectedError]);

  // The archive is a separate read, so a failure there never hides the board itself.
  useEffect(() => {
    if (!teamId) return;
    const controller = new AbortController();
    setArchive(null);
    setArchiveError("");
    tournaments.teamHistory(teamId, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setArchive(next);
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setArchiveError(protectedError(reason, "The competition archive could not be loaded"));
      },
    );
    return () => controller.abort();
  }, [tournaments, teamId, protectedError]);

  const back = (
    <button
      type="button"
      className="hooma-outline-control hooma-action"
      onClick={() =>
        navigate(`/tournaments/${encodeURIComponent(tournamentId)}`, { state: { tab: "teams" } })
      }
    >
      Back to tournament
    </button>
  );

  // The fixture page returns here: its route carries the coaching context so the back control names it.
  const coachingHref = `/tournaments/${encodeURIComponent(tournamentId)}/entries/${encodeURIComponent(entryId)}/coaching`;
  const openFixture = (matchId: string) =>
    navigate(
      `/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}`,
      {
        state: { returnTo: coachingHref },
      },
    );

  if (error) {
    return (
      <div className="page tournaments-page coaching-board">
        <div className="hooma-lane--content coaching-board__stack">
          {back}
          <p className="error-box" role="alert">
            {error}
          </p>
        </div>
      </div>
    );
  }
  if (!board) {
    return (
      <div className="page tournaments-page coaching-board">
        <div className="hooma-lane--content coaching-board__stack">
          {back}
          <p className="muted" role="status">
            Loading the coaching board…
          </p>
        </div>
      </div>
    );
  }

  const team: Side = board.entry.team ?? {
    id: board.entry.id,
    name: "Unavailable team",
    badgeUrl: null,
  };
  const next = board.nextFixture;

  return (
    <div className="page tournaments-page coaching-board">
      <div className="hooma-lane--content coaching-board__stack">
        <header className="coaching-board__head">
          {back}
          <h1>{team.name}</h1>
          <p className="muted">
            {board.tournament.name} · {statusLabel(board.tournament.status)}
          </p>
        </header>

        <section aria-labelledby="coaching-next">
          <h2 id="coaching-next">Next fixture</h2>
          {next ? (
            <TeamMatchCard
              eyebrow={`${fixtureRoundLabel(next.round, board.totalRounds, board.tournament.competition)} · ${next.position}`}
              statusLabel="Scheduled"
              statusTone="accent"
              home={team}
              away={next.opponent}
              openLabel="To be decided"
              centerLabel="VS"
              dateLabel={next.scheduledAt ? formatKickoff(next.scheduledAt) : "Kick-off not set"}
              venue={next.venueLabel}
            >
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => openFixture(next.matchId)}
              >
                Open fixture
              </button>
            </TeamMatchCard>
          ) : (
            <p className="muted">No fixture remains for this team in this tournament.</p>
          )}
        </section>

        <section aria-labelledby="coaching-results">
          <h2 id="coaching-results">Official results</h2>
          {board.results.length === 0 ? (
            <p className="muted">No official result yet.</p>
          ) : (
            <ol className="tournaments-history" aria-label="Official results">
              {board.results.map((fixture) => (
                <li key={fixture.matchId}>
                  <strong>
                    {fixture.outcome === "WON" ? "Won" : "Lost"} {scoreText(fixture)}
                  </strong>
                  <span>
                    {fixtureRoundLabel(
                      fixture.round,
                      board.totalRounds,
                      board.tournament.competition,
                    )}{" "}
                    · vs {fixture.opponent?.name ?? "Opponent to be decided"}
                  </span>
                  {fixture.scheduledAt ? <span>{formatKickoff(fixture.scheduledAt)}</span> : null}
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action"
                    onClick={() => openFixture(fixture.matchId)}
                  >
                    Open fixture
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="coaching-archive">
          <h2 id="coaching-archive">Competition archive</h2>
          {archiveError ? (
            <p className="error-box" role="alert">
              {archiveError}
            </p>
          ) : !archive ? (
            <p className="muted" role="status">
              Loading the archive…
            </p>
          ) : archive.items.length === 0 ? (
            <p className="muted">This team has no accepted competition yet.</p>
          ) : (
            <ol className="tournaments-history" aria-label="Competition archive">
              {archive.items.map((item) => (
                <li key={item.entryId}>
                  <strong>
                    <button
                      type="button"
                      className="coaching-board__link"
                      onClick={() =>
                        navigate(`/tournaments/${encodeURIComponent(item.tournamentId)}`)
                      }
                    >
                      {item.name}
                    </button>
                  </strong>
                  <span>
                    {statusLabel(item.status)} · {item.wins} won from {item.played} played
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
