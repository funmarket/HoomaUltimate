import { useCallback, useEffect, useMemo, useState } from "react";
import { TeamBadge, TeamPeopleIcon } from "@hooma/ui";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import type { ManagedTeam } from "../api";
import { useHoomaFrontend } from "../context";
import { pitchVenueLocalDateTimeToIso } from "../pitch/pitch-calendar-time";
import { createTournamentsApi } from "./api";
import { TournamentFixture } from "./TournamentFixture";
import {
  currentRound,
  formatLabel,
  groupRounds,
  roundLabel,
  statusLabel,
  statusTone,
} from "./tournament-format";
import "./tournaments.css";

type Tab = "fixtures" | "teams";

export function TournamentDetailPage({ tournamentId }: { tournamentId: string }) {
  const { api, transport, protectedError, authenticationHref } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [myTeams, setMyTeams] = useState<ManagedTeam[]>([]);
  const [teamId, setTeamId] = useState("");
  const [tab, setTab] = useState<Tab | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const signInHref = authenticationHref(`/tournaments/${encodeURIComponent(tournamentId)}`);

  const load = useCallback(async () => {
    try {
      setDetail(await tournaments.detail(tournamentId));
      setError("");
    } catch (reason) {
      setError(protectedError(reason, "The tournament could not be loaded"));
    } finally {
      setLoading(false);
    }
  }, [tournaments, tournamentId, protectedError]);

  useEffect(() => {
    void load();
    void api.teams.managed().then(setMyTeams, () => setMyTeams([]));
  }, [load, api]);

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(done);
      await load();
    } catch (reason) {
      setError(protectedError(reason, "That could not be completed"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page tournaments-page">
        <p className="muted">Loading tournament...</p>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="page tournaments-page">
        <div className="hooma-lane--content tournaments-stack">
          <div className="error-box">{error || "Tournament not found"}</div>
          {signInHref ? (
            <a className="hooma-outline-control hooma-action" href={signInHref}>
              Sign in
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  const entriesById = new Map(detail.entries.map((entry) => [entry.id, entry]));
  const rounds = groupRounds(detail.matches);
  const open = detail.status === "REGISTRATION_OPEN";
  const activeTab: Tab = tab ?? (rounds.length > 0 ? "fixtures" : "teams");
  const activeRound = round ?? currentRound(rounds);
  const enteredTeamIds = new Set(
    detail.entries.flatMap((entry) => (entry.team ? [entry.team.id] : [])),
  );
  const enterable = myTeams.filter((team) => !enteredTeamIds.has(team.id));
  const pending = detail.entries.filter((entry) => entry.status === "PENDING");
  const champion = detail.championEntryId ? entriesById.get(detail.championEntryId) : undefined;
  const shownMatches = rounds.find(([number]) => number === activeRound)?.[1] ?? [];

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack">
        <header className="team-match-card tournament-card">
          <div className="team-match-card__top">
            <span className="team-match-card__eyebrow">
              <a href="/tournaments">Tournaments</a> · {formatLabel(detail.format)} · Knockout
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

        <div className="hooma-lane--nav">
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
        </div>

        {notice ? <div className="success-box">{notice}</div> : null}
        {error ? <div className="error-box">{error}</div> : null}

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
                      tournament={detail}
                      totalRounds={rounds.length}
                      entries={entriesById}
                      handlers={{
                        busy,
                        onSchedule: (target, localTime, venue) => {
                          const converted = localTime
                            ? pitchVenueLocalDateTimeToIso(localTime, detail.timezone)
                            : null;
                          if (converted && converted.kind !== "OK") {
                            setError("Choose a valid kick-off time for the tournament time zone.");
                            return;
                          }
                          void act(
                            () =>
                              tournaments.schedule(detail.id, target.id, {
                                ...(converted ? { scheduledAt: converted.iso } : {}),
                                ...(venue.trim() ? { venueLabel: venue.trim() } : {}),
                              }),
                            "Fixture saved.",
                          );
                        },
                        loadHistory: (target) =>
                          tournaments.resultHistory(detail.id, target.id).then((r) => r.items),
                        onResult: (
                          target,
                          [homeScore, awayScore, homePenalties, awayPenalties],
                          reason,
                        ) => {
                          const result = {
                            homeScore,
                            awayScore,
                            ...(homePenalties !== null && awayPenalties !== null
                              ? { homePenalties, awayPenalties }
                              : {}),
                          };
                          void act(
                            () =>
                              reason === null
                                ? tournaments.recordResult(detail.id, target.id, result)
                                : tournaments.correctResult(detail.id, target.id, {
                                    ...result,
                                    reason,
                                  }),
                            reason === null ? "Result recorded." : "Result corrected.",
                          );
                        },
                      }}
                    />
                  </li>
                ))}
              </ul>
            </>
          )
        ) : (
          <>
            {open && enterable.length > 0 ? (
              <form
                className="panel tournaments-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(
                    () => tournaments.register(detail.id, teamId),
                    "Entry requested. The organizer will decide.",
                  );
                }}
              >
                <label className="tournaments-field">
                  <span>Enter a team you manage</span>
                  <select value={teamId} required onChange={(e) => setTeamId(e.target.value)}>
                    <option value="">Choose a team</option>
                    {enterable.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="hooma-outline-control hooma-action hooma-outline-control--primary"
                  type="submit"
                  disabled={busy || !teamId}
                >
                  Request entry
                </button>
              </form>
            ) : null}
            {detail.entries.length === 0 ? <p className="muted">No teams yet.</p> : null}
            <ul className="tournaments-entries">
              {detail.entries.map((entry) => (
                <li key={entry.id} className="panel">
                  <TeamBadge
                    name={entry.team?.name ?? "Unavailable team"}
                    src={entry.team?.badgeUrl}
                    className="tournaments-entry-crest"
                  />
                  <span className="tournaments-entry-name">
                    {entry.seed ? `${entry.seed}. ` : ""}
                    {entry.team?.name ?? "Unavailable team"}
                    {entry.status === "ACCEPTED" ? null : (
                      <small className="muted"> · {entry.status.toLowerCase()}</small>
                    )}
                  </span>
                  <span className="tournaments-actions">
                    {detail.isOrganizer && entry.status === "PENDING" && open ? (
                      <>
                        <button
                          type="button"
                          className="hooma-outline-control hooma-action hooma-outline-control--primary"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => tournaments.decide(detail.id, entry.id, "ACCEPTED"),
                              "Team accepted.",
                            )
                          }
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="hooma-outline-control hooma-action hooma-outline-control--danger"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => tournaments.decide(detail.id, entry.id, "REJECTED"),
                              "Entry declined.",
                            )
                          }
                        >
                          Decline
                        </button>
                      </>
                    ) : null}
                    {entry.canWithdraw ? (
                      <button
                        type="button"
                        className="hooma-outline-control hooma-action"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () => tournaments.withdraw(detail.id, entry.id),
                            "Entry withdrawn.",
                          )
                        }
                      >
                        Withdraw
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </>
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
                void act(() => tournaments.start(detail.id), "The tournament has started.")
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
                void act(() => tournaments.cancel(detail.id), "The tournament was cancelled.");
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
