import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TeamMatchCard } from "@hooma/ui/team";
import type {
  TournamentCoachingBoard,
  TournamentCoachingFixture,
  TournamentTeamHistory,
} from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { useHoomaTranslation } from "@hooma/ui";
import { useTeamsFailure, useTeamsText, type TeamsText } from "../teams/use-teams-text";
import { createTournamentsApi } from "./api";
import { fixtureRoundLabel, formatKickoff, statusLabel } from "./tournament-format";
import "./tournaments.css";

type Side = { id: string; name: string; badgeUrl: string | null };

function scoreText(t: TeamsText, fixture: TournamentCoachingFixture): string {
  if (fixture.scoreFor === null || fixture.scoreAgainst === null) return "";
  const score = `${fixture.scoreFor}–${fixture.scoreAgainst}`;
  return fixture.penaltiesFor !== null && fixture.penaltiesAgainst !== null
    ? `${score} (${t("pensShort", { score: `${fixture.penaltiesFor}–${fixture.penaltiesAgainst}` })})`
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
  const { transport } = useHoomaFrontend();
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { language } = useHoomaTranslation();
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
        setError(failure(reason, "coachingFailed"));
      },
    );
    return () => controller.abort();
  }, [tournaments, tournamentId, entryId, failure]);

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
        setArchiveError(failure(reason, "coachingArchiveFailed"));
      },
    );
    return () => controller.abort();
  }, [tournaments, teamId, failure]);

  const back = (
    <button
      type="button"
      className="hooma-outline-control hooma-action"
      onClick={() =>
        navigate(`/tournaments/${encodeURIComponent(tournamentId)}`, { state: { tab: "teams" } })
      }
    >
      {t("backToTournament")}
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
            {t("coachingLoading")}
          </p>
        </div>
      </div>
    );
  }

  const team: Side = board.entry.team ?? {
    id: board.entry.id,
    name: t("unavailableTeam"),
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
            {board.tournament.name} · {statusLabel(t, board.tournament.status)}
          </p>
        </header>

        <section aria-labelledby="coaching-next">
          <h2 id="coaching-next">{t("coachingNext")}</h2>
          {next ? (
            <TeamMatchCard
              eyebrow={`${fixtureRoundLabel(t, next.round, board.totalRounds, board.tournament.competition)} · ${next.position}`}
              statusLabel={t("matchScheduled")}
              statusTone="accent"
              home={team}
              away={next.opponent}
              openLabel={t("matchUndecided")}
              centerLabel="VS"
              dateLabel={
                next.scheduledAt ? formatKickoff(next.scheduledAt, language) : t("matchUnscheduled")
              }
              venue={next.venueLabel}
            >
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => openFixture(next.matchId)}
              >
                {t("fixtureOpen")}
              </button>
            </TeamMatchCard>
          ) : (
            <p className="muted">{t("coachingNoNext")}</p>
          )}
        </section>

        <section aria-labelledby="coaching-results">
          <h2 id="coaching-results">{t("coachingResults")}</h2>
          {board.results.length === 0 ? (
            <p className="muted">{t("coachingNoResults")}</p>
          ) : (
            <ol className="tournaments-history" aria-label={t("coachingResults")}>
              {board.results.map((fixture) => (
                <li key={fixture.matchId}>
                  <strong>
                    {t(fixture.outcome === "WON" ? "won" : "lost")}{" "}
                    <bdi>{scoreText(t, fixture)}</bdi>
                  </strong>
                  <span>
                    {fixtureRoundLabel(
                      t,
                      fixture.round,
                      board.totalRounds,
                      board.tournament.competition,
                    )}{" "}
                    · {t("versus")} {fixture.opponent?.name ?? t("coachingOpponentOpen")}
                  </span>
                  {fixture.scheduledAt ? (
                    <span>{formatKickoff(fixture.scheduledAt, language)}</span>
                  ) : null}
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action"
                    onClick={() => openFixture(fixture.matchId)}
                  >
                    {t("fixtureOpen")}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="coaching-archive">
          <h2 id="coaching-archive">{t("coachingArchive")}</h2>
          {archiveError ? (
            <p className="error-box" role="alert">
              {archiveError}
            </p>
          ) : !archive ? (
            <p className="muted" role="status">
              {t("coachingArchiveLoading")}
            </p>
          ) : archive.items.length === 0 ? (
            <p className="muted">{t("coachingArchiveEmpty")}</p>
          ) : (
            <ol className="tournaments-history" aria-label={t("coachingArchive")}>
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
                    {statusLabel(t, item.status)} ·{" "}
                    {t("coachingRecord", { wins: item.wins, played: item.played })}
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
