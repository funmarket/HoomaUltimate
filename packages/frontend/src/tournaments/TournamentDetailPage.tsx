import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { TeamBadge, TeamPeopleIcon } from "@hooma/ui";
import { useHoomaFrontend } from "../context";
import { zonedInputToInstant } from "../time/zoned-wall-time";
import { createTournamentsApi } from "./api";
import { createRefereeBoardApi } from "../officiating/api";
import { TournamentEntries } from "./TournamentEntries";
import { TournamentFixture } from "./TournamentFixture";
import {
  currentRound,
  formatLabel,
  groupRounds,
  roundLabel,
  statusLabel,
  statusTone,
} from "./tournament-format";
import { useTournamentDetail } from "./use-tournament-detail";
import "./tournaments.css";

type Tab = "fixtures" | "teams";

/** Keyed by tournament, so opening another tournament starts with fresh tabs, rounds, forms and requests. */
export function TournamentDetailPage({ tournamentId }: { tournamentId: string }) {
  return <TournamentDetail key={tournamentId} tournamentId={tournamentId} />;
}

function TournamentDetail({ tournamentId }: { tournamentId: string }) {
  const { api, transport, authenticationHref } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const referee = useMemo(() => createRefereeBoardApi(transport), [transport]);
  const loadManagedTeams = useCallback(() => api.teams.managed(), [api]);
  const {
    detail,
    error,
    errorScope,
    notice,
    busy,
    stale,
    signInRequired,
    retryable,
    reload,
    run,
    fail,
  } = useTournamentDetail(tournaments, tournamentId);
  const [tab, setTab] = useState<Tab | null>(null);
  const [round, setRound] = useState<number | null>(null);

  if (!detail) {
    const signInHref = signInRequired
      ? authenticationHref(`/tournaments/${encodeURIComponent(tournamentId)}`)
      : null;
    return (
      <div className="page tournaments-page">
        <div className="hooma-lane--content tournaments-stack" aria-busy={!error}>
          {error ? (
            <>
              <div className="error-box" role="alert">
                {error}
              </div>
              {signInHref ? (
                <a className="hooma-outline-control hooma-action" href={signInHref}>
                  Sign in
                </a>
              ) : retryable && !signInRequired ? (
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  onClick={reload}
                >
                  Try again
                </button>
              ) : null}
            </>
          ) : (
            <div className="tournaments-skeleton" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  }

  const entriesById = new Map(detail.entries.map((entry) => [entry.id, entry]));
  const rounds = groupRounds(detail.matches);
  const open = detail.status === "REGISTRATION_OPEN";
  const activeTab: Tab = tab ?? (rounds.length > 0 ? "fixtures" : "teams");
  const activeRound = round ?? currentRound(rounds);
  const pending = detail.entries.filter((entry) => entry.status === "PENDING");
  const champion = detail.championEntryId ? entriesById.get(detail.championEntryId) : undefined;
  const shownMatches = rounds.find(([number]) => number === activeRound)?.[1] ?? [];

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack">
        <header className="team-match-card tournament-card">
          <div className="team-match-card__top">
            <span className="team-match-card__eyebrow">
              <Link to="/tournaments">Tournaments</Link> · {formatLabel(detail.format)} · Knockout
            </span>
            <span
              className={`team-match-card__status team-match-card__status--${statusTone(detail.status)}`}
            >
              {statusLabel(detail.status)}
            </span>
          </div>
          <h1 className="tournament-card__name">{detail.name}</h1>
          <ul className="team-match-card__meta">
            <li>
              <TeamPeopleIcon />
              <span>
                {detail.acceptedTeams} of {detail.maxTeams} teams
              </span>
            </li>
          </ul>
          {detail.description ? (
            <p className="team-match-card__message">{detail.description}</p>
          ) : null}
          {champion ? (
            <p className="tournament-card__champion">
              <TeamBadge
                name={champion.team?.name ?? "Unavailable team"}
                src={champion.team?.badgeUrl}
                className="tournament-card__champion-crest"
              />
              <span>Champion · {champion.team?.name ?? "Unavailable team"}</span>
            </p>
          ) : null}
        </header>

        <nav className="teams-tabs" aria-label="Tournament sections">
          {(["fixtures", "teams"] as const).map((key) => (
            <button
              key={key}
              type="button"
              className={activeTab === key ? "teams-tab active" : "teams-tab"}
              aria-pressed={activeTab === key}
              onClick={() => setTab(key)}
            >
              {key === "fixtures" ? "Fixtures" : "Teams"}
            </button>
          ))}
        </nav>

        <div aria-live="polite">
          {notice ? <div className="success-box">{notice}</div> : null}
          {error && errorScope === null ? <div className="error-box">{error}</div> : null}
          {stale ? (
            <button type="button" className="hooma-outline-control hooma-action" onClick={reload}>
              Reload
            </button>
          ) : null}
        </div>

        {activeTab === "fixtures" ? (
          rounds.length === 0 ? (
            <p className="muted">Fixtures are created when the organizer starts the tournament.</p>
          ) : (
            <>
              {rounds.length > 1 ? (
                <nav className="teams-tabs" aria-label="Rounds">
                  {rounds.map(([number]) => (
                    <button
                      key={number}
                      type="button"
                      className={activeRound === number ? "teams-tab active" : "teams-tab"}
                      aria-pressed={activeRound === number}
                      onClick={() => setRound(number)}
                    >
                      {roundLabel(number, rounds.length)}
                    </button>
                  ))}
                </nav>
              ) : null}
              <ul className="tournaments-matches">
                {shownMatches.map((match) => (
                  <li key={match.id}>
                    <TournamentFixture
                      match={match}
                      referee={referee}
                      tournament={detail}
                      totalRounds={rounds.length}
                      entries={entriesById}
                      busy={busy}
                      error={errorScope === match.id ? error : ""}
                      loadHistory={(signal) =>
                        tournaments.resultHistory(detail.id, match.id, signal).then((r) => r.items)
                      }
                      onSchedule={(localTime, venue) => {
                        const converted = localTime
                          ? zonedInputToInstant(localTime, detail.timezone)
                          : null;
                        if (converted && converted.kind !== "OK") {
                          fail(
                            "Choose a valid kick-off time for the tournament time zone.",
                            match.id,
                          );
                          return Promise.resolve(false);
                        }
                        return run(
                          () =>
                            tournaments.schedule(detail.id, match.id, {
                              ...(converted ? { scheduledAt: converted.iso } : {}),
                              ...(venue.trim() ? { venueLabel: venue.trim() } : {}),
                            }),
                          "Fixture saved.",
                          match.id,
                        );
                      }}
                      onResult={(scores, reason) => {
                        const [homeScore, awayScore, homePenalties, awayPenalties] = scores;
                        const result = {
                          homeScore,
                          awayScore,
                          ...(homePenalties !== null && awayPenalties !== null
                            ? { homePenalties, awayPenalties }
                            : {}),
                        };
                        return run(
                          () =>
                            reason === null
                              ? tournaments.recordResult(detail.id, match.id, result)
                              : tournaments.correctResult(detail.id, match.id, {
                                  ...result,
                                  reason,
                                }),
                          reason === null ? "Result recorded." : "Result corrected.",
                          match.id,
                        );
                      }}
                    />
                  </li>
                ))}
              </ul>
            </>
          )
        ) : (
          <TournamentEntries
            detail={detail}
            tournaments={tournaments}
            loadManagedTeams={loadManagedTeams}
            busy={busy}
            run={run}
          />
        )}

        {detail.isOrganizer && open ? (
          <section className="panel tournaments-form" aria-label="Organizer">
            <p className="muted">
              {pending.length > 0
                ? `Decide ${pending.length} pending ${pending.length === 1 ? "entry" : "entries"} before starting.`
                : "Teams are seeded in the order they entered; top seeds get byes when the field is not a power of two."}
            </p>
            <button
              type="button"
              className="hooma-outline-control hooma-action hooma-outline-control--primary"
              disabled={busy || pending.length > 0 || detail.acceptedTeams < 2}
              onClick={() =>
                void run(() => tournaments.start(detail.id), "The tournament has started.")
              }
            >
              Start tournament
            </button>
          </section>
        ) : null}
        {detail.isOrganizer && (open || detail.status === "IN_PROGRESS") ? (
          <button
            type="button"
            className="hooma-outline-control hooma-action hooma-outline-control--danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Cancel this tournament?")) {
                void run(() => tournaments.cancel(detail.id), "The tournament was cancelled.");
              }
            }}
          >
            Cancel tournament
          </button>
        ) : null}
      </div>
    </div>
  );
}
