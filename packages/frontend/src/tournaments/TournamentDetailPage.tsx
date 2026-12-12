import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import type { ManagedTeam } from "../api";
import { useHoomaFrontend } from "../context";
import {
  formatPitchCalendarTime,
  pitchCalendarClockInput,
  pitchVenueLocalDateTimeToIso,
} from "../pitch/pitch-calendar-time";
import { createTournamentsApi } from "./api";
import { formatLabel, groupRounds, roundLabel, statusLabel } from "./tournament-format";
import "./tournaments.css";

type TeamName = (entryId: string | null) => string;

function MatchCard({
  match,
  teamName,
  tournament,
  busy,
  onSchedule,
  onResult,
}: {
  match: TournamentMatch;
  teamName: TeamName;
  tournament: TournamentDetail;
  busy: boolean;
  onSchedule: (match: TournamentMatch, localTime: string, venue: string) => void;
  onResult: (
    match: TournamentMatch,
    scores: [number, number, number | null, number | null],
  ) => void;
}) {
  const savedWhen = match.scheduledAt
    ? `${new Date(match.scheduledAt).toLocaleDateString("en-CA", { timeZone: tournament.timezone })}T${pitchCalendarClockInput(match.scheduledAt, tournament.timezone)}`
    : "";
  const [when, setWhen] = useState(savedWhen);
  const [venue, setVenue] = useState(match.venueLabel ?? "");
  const [home, setHome] = useState("0");
  const [away, setAway] = useState("0");
  const [homePens, setHomePens] = useState("");
  const [awayPens, setAwayPens] = useState("");
  const ready = Boolean(match.homeEntryId && match.awayEntryId);
  const bye = Boolean(match.completedAt && match.homeScore === null);
  const canManage =
    tournament.isOrganizer && tournament.status === "IN_PROGRESS" && !match.completedAt;
  const level = home === away;
  const penaltiesValid = !level || (homePens !== "" && awayPens !== "" && homePens !== awayPens);
  const scheduleChanged =
    (when !== "" && when !== savedWhen) ||
    (venue.trim() !== "" && venue.trim() !== (match.venueLabel ?? ""));

  function submitResult(event: FormEvent) {
    event.preventDefault();
    onResult(match, [
      Number(home),
      Number(away),
      level ? Number(homePens) : null,
      level ? Number(awayPens) : null,
    ]);
  }

  return (
    <li className="panel tournaments-match">
      {(["homeEntryId", "awayEntryId"] as const).map((side) => {
        const id = match[side];
        const score = side === "homeEntryId" ? match.homeScore : match.awayScore;
        const pens = side === "homeEntryId" ? match.homePenalties : match.awayPenalties;
        return (
          <div
            key={side}
            className={
              id && id === match.winnerEntryId ? "tournaments-side is-winner" : "tournaments-side"
            }
          >
            <span>{id ? teamName(id) : "To be decided"}</span>
            <b>
              {score ?? ""}
              {pens !== null ? ` (${pens})` : ""}
            </b>
          </div>
        );
      })}
      {bye ? <p className="muted">Bye: advances without playing.</p> : null}
      {match.scheduledAt || match.venueLabel ? (
        <p className="muted">
          {match.scheduledAt
            ? formatPitchCalendarTime(match.scheduledAt, tournament.timezone)
            : null}
          {match.scheduledAt && match.venueLabel ? " · " : null}
          {match.venueLabel}
        </p>
      ) : null}
      {canManage ? (
        <div className="tournaments-tools">
          <details className="tournaments-tool">
            <summary className="hooma-outline-control hooma-action">Fixture</summary>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onSchedule(match, when, venue);
              }}
            >
              <label>
                Kick-off ({tournament.timezone})
                <input
                  type="datetime-local"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                />
              </label>
              <label>
                Venue
                <input value={venue} maxLength={120} onChange={(e) => setVenue(e.target.value)} />
              </label>
              <button
                className="hooma-outline-control hooma-action hooma-outline-control--primary"
                type="submit"
                disabled={busy || !scheduleChanged}
              >
                Save fixture
              </button>
            </form>
          </details>
          <details className="tournaments-tool">
            <summary
              className="hooma-outline-control hooma-action"
              aria-disabled={!ready}
              onClick={(event) => {
                if (!ready) event.preventDefault();
              }}
            >
              Result
            </summary>
            {ready ? (
              <form onSubmit={submitResult}>
                <div className="tournaments-scores">
                  <label>
                    {teamName(match.homeEntryId)}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={99}
                      value={home}
                      onChange={(e) => setHome(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    {teamName(match.awayEntryId)}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={99}
                      value={away}
                      onChange={(e) => setAway(e.target.value)}
                      required
                    />
                  </label>
                </div>
                {level ? (
                  <div className="tournaments-scores">
                    <label>
                      Penalties
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={99}
                        value={homePens}
                        onChange={(e) => setHomePens(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Penalties
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={99}
                        value={awayPens}
                        onChange={(e) => setAwayPens(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                ) : null}
                <button
                  className="hooma-outline-control hooma-action hooma-outline-control--primary"
                  type="submit"
                  disabled={busy || !penaltiesValid}
                >
                  Record result
                </button>
              </form>
            ) : null}
          </details>
        </div>
      ) : null}
    </li>
  );
}

export function TournamentDetailPage({ tournamentId }: { tournamentId: string }) {
  const { api, transport, protectedError, authenticationHref } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [myTeams, setMyTeams] = useState<ManagedTeam[]>([]);
  const [teamId, setTeamId] = useState("");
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

  if (loading)
    return (
      <div className="page tournaments-page">
        <p className="muted">Loading tournament...</p>
      </div>
    );
  if (!detail) {
    return (
      <div className="page tournaments-page">
        <div className="hooma-lane--content">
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

  const names = new Map(detail.entries.map((entry) => [entry.id, entry.team.name]));
  const teamName: TeamName = (entryId) =>
    entryId ? (names.get(entryId) ?? "Team") : "To be decided";
  const rounds = groupRounds(detail.matches);
  const open = detail.status === "REGISTRATION_OPEN";
  const enteredTeamIds = new Set(detail.entries.map((entry) => entry.team.id));
  const enterable = myTeams.filter((team) => !enteredTeamIds.has(team.id));
  const pending = detail.entries.filter((entry) => entry.status === "PENDING");
  const champion = detail.championEntryId ? teamName(detail.championEntryId) : null;

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack">
        <header className="panel">
          <p className="muted">
            <a href="/tournaments">Tournaments</a>
          </p>
          <h1>{detail.name}</h1>
          <p className="muted">
            {formatLabel(detail.format)} · {detail.acceptedTeams}/{detail.maxTeams} teams ·{" "}
            {statusLabel(detail.status)}
          </p>
          {detail.description ? <p>{detail.description}</p> : null}
          {champion ? <p className="tournaments-champion">Champion: {champion}</p> : null}
        </header>
        {notice ? <div className="success-box">{notice}</div> : null}
        {error ? <div className="error-box">{error}</div> : null}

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
            <label>
              Enter a team you manage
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

        <section className="panel" aria-label="Teams">
          <h2>Teams</h2>
          {detail.entries.length === 0 ? <p className="muted">No teams yet.</p> : null}
          <ul className="tournaments-entries">
            {detail.entries.map((entry) => (
              <li key={entry.id}>
                <span>
                  {entry.seed ? `${entry.seed}. ` : ""}
                  {entry.team.name}
                </span>
                <span className="muted">
                  {entry.status === "ACCEPTED" ? "" : entry.status.toLowerCase()}
                </span>
                {detail.isOrganizer && entry.status === "PENDING" && open ? (
                  <span className="tournaments-actions">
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
                  </span>
                ) : null}
                {entry.canWithdraw ? (
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action"
                    disabled={busy}
                    onClick={() =>
                      void act(() => tournaments.withdraw(detail.id, entry.id), "Entry withdrawn.")
                    }
                  >
                    Withdraw
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {detail.isOrganizer && open ? (
          <section className="panel tournaments-form" aria-label="Organizer">
            <p className="muted">
              {pending.length > 0
                ? `Decide ${pending.length} pending ${pending.length === 1 ? "entry" : "entries"} before starting.`
                : "Teams are seeded in the order they entered. The first seeds get byes when the field is not a power of two."}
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

        {rounds.map(([round, matches]) => (
          <section key={round} aria-label={roundLabel(round, rounds.length)}>
            <h2>{roundLabel(round, rounds.length)}</h2>
            <ul className="tournaments-matches">
              {matches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  teamName={teamName}
                  tournament={detail}
                  busy={busy}
                  onSchedule={(target, localTime, venue) => {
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
                  }}
                  onResult={(target, [homeScore, awayScore, homePenalties, awayPenalties]) =>
                    void act(
                      () =>
                        tournaments.recordResult(detail.id, target.id, {
                          homeScore,
                          awayScore,
                          ...(homePenalties !== null && awayPenalties !== null
                            ? { homePenalties, awayPenalties }
                            : {}),
                        }),
                      "Result recorded.",
                    )
                  }
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
