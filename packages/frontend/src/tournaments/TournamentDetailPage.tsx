import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { TeamBadge, TeamPeopleIcon } from "@hooma/ui/team";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { zonedInputToInstant } from "../time/zoned-wall-time";
import { competitionLabel, fixtureRoundLabel, viewerTimeZone } from "./tournament-format";
import type { TournamentMatch } from "@hooma/contracts/tournaments";
import { createTournamentsApi } from "./api";
import { createRefereeBoardApi } from "../officiating/api";
import { useTournamentVenueCopy } from "./TournamentVenueField";
import { TournamentEntries } from "./TournamentEntries";
import { TournamentBracket } from "./TournamentBracket";
import { TournamentFixture } from "./TournamentFixture";
import { TournamentDrawPreview } from "./TournamentDrawPreview";
import {
  currentRound,
  formatLabel,
  groupRounds,
  statusLabel,
  statusTone,
} from "./tournament-format";
import {
  readFixtureReturn,
  readReturnState,
  type FixtureNavigation,
  type TournamentTab,
} from "./tournament-navigation";
import { TournamentMatchday } from "./TournamentMatchday";
import { TournamentStandings } from "./TournamentStandings";
import { useTournamentDetail } from "./use-tournament-detail";
import {
  bracketMemoryKey,
  readBracketMemory,
  writeBracketMemory,
} from "./tournament-bracket-memory";
import "./tournaments.css";

/**
 * Keyed by tournament and fixture, so opening another tournament or fixture starts fresh: tabs, rounds, forms and
 * requests never leak between them. With `matchId` it shows that one fixture, with its own scheduling and result tools.
 */
export function TournamentDetailPage({
  tournamentId,
  matchId,
}: {
  tournamentId: string;
  matchId?: string | undefined;
}) {
  return (
    <TournamentDetail
      key={`${tournamentId}:${matchId ?? ""}`}
      tournamentId={tournamentId}
      matchId={matchId}
    />
  );
}

function TournamentDetail({
  tournamentId,
  matchId,
}: {
  tournamentId: string;
  matchId: string | undefined;
}) {
  const { api, transport, authenticationHref } = useHoomaFrontend();
  const venueCopy = useTournamentVenueCopy();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const identity = useIdentityScope();
  const requestedEntry = new URLSearchParams(location.search).get("entry");
  const invitationEntry =
    requestedEntry && /^[A-Za-z0-9_-]+$/.test(requestedEntry) ? requestedEntry : null;
  const bracketKey = bracketMemoryKey(identity, tournamentId);
  const saved = !matchId && navigationType === "POP" ? readBracketMemory(bracketKey) : null;
  const arrival =
    saved?.detailKey === location.key
      ? {
          ...readReturnState(location.state),
          tab: "bracket" as const,
          round: saved.round,
          scrollY: saved.scrollY,
          focus: "full-bracket" as const,
        }
      : readReturnState(location.state);
  const fixtureBack = readFixtureReturn(location.state);
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const referee = useMemo(() => createRefereeBoardApi(transport), [transport]);
  const loadManagedTeams = useCallback(() => api.teams.managed(), [api]);
  const searchInviteTeams = useCallback(
    (search: string, cursor?: string) =>
      api.teams.publicList({ search, limit: 20, ...(cursor && { cursor }) }),
    [api],
  );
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
  const [tab, setTab] = useState<TournamentTab | null>(
    invitationEntry ? "teams" : (arrival.tab ?? null),
  );
  useEffect(() => {
    if (invitationEntry) setTab("teams");
  }, [location.key, invitationEntry]);
  const [round, setRound] = useState<number | null>(arrival.round ?? null);
  const restored = useRef(false);

  // Returning from a fixture or the full bracket puts the page back where the viewer left it.
  useEffect(() => {
    if (!detail || restored.current) return;
    restored.current = true;
    if (arrival.scrollY !== undefined) window.scrollTo({ top: arrival.scrollY });
    if (arrival.focus === "full-bracket") {
      document.getElementById("full-bracket-button")?.focus({ preventScroll: true });
    }
  });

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
  const isLeague = detail.competition === "LEAGUE";
  // A league has a table where a knockout has a bracket; a requested tab of the other kind falls back.
  const requestedTab: TournamentTab = tab ?? (rounds.length > 0 ? "bracket" : "teams");
  const activeTab: TournamentTab =
    isLeague && requestedTab === "bracket"
      ? "table"
      : !isLeague && requestedTab === "table"
        ? "bracket"
        : requestedTab;
  const activeRound = round ?? currentRound(rounds);
  const pending = detail.entries.filter((entry) => entry.status === "PENDING");
  const champion = detail.championEntryId ? entriesById.get(detail.championEntryId) : undefined;
  const shownMatches = rounds.find(([number]) => number === activeRound)?.[1] ?? [];
  const focused = matchId ? detail.matches.find((match) => match.id === matchId) : undefined;
  const detailHref = `/tournaments/${encodeURIComponent(tournamentId)}`;
  const back = fixtureBack ?? { returnTo: detailHref, returnState: { tab: "bracket" as const } };
  const backLabel = back.returnTo.endsWith("/bracket")
    ? "full bracket"
    : back.returnTo.includes("/entries/")
      ? "coaching board"
      : back.returnState.tab === "matchday"
        ? "matchday"
        : back.returnState.tab === "fixtures"
          ? "fixtures"
          : back.returnState.tab === "teams"
            ? "teams"
            : "bracket";

  function openFixture(navigation: FixtureNavigation) {
    navigate(navigation.to, {
      state: { returnTo: navigation.returnTo, returnState: navigation.returnState },
    });
  }

  function openFullBracket() {
    writeBracketMemory(bracketKey, {
      ...readBracketMemory(bracketKey),
      detailKey: location.key,
      round: activeRound,
      scrollY: window.scrollY,
    });
    navigate(`${detailHref}/bracket`, {
      state: { round: activeRound, scrollY: window.scrollY },
    });
  }

  const fixtureCard = (match: TournamentMatch) => (
    <TournamentFixture
      match={match}
      referee={referee}
      lineup={tournaments}
      tournament={detail}
      totalRounds={rounds.length}
      entries={entriesById}
      busy={busy}
      error={errorScope === match.id ? error : ""}
      loadHistory={(signal) =>
        tournaments.resultHistory(detail.id, match.id, signal).then((r) => r.items)
      }
      loadTeamFacts={(signal) => tournaments.viewerStats(detail.id, match.id, signal)}
      onSchedule={(localTime, venue) => {
        // Entered in the scheduling user's device zone; the stored instant is UTC and is the only thing saved.
        const viewer = viewerTimeZone();
        if (localTime && !viewer.known) {
          fail(
            "This device does not report a time zone, so kick-off cannot be set here.",
            match.id,
          );
          return Promise.resolve(false);
        }
        const converted = localTime ? zonedInputToInstant(localTime, viewer.zone) : null;
        if (converted && converted.kind !== "OK") {
          fail("Choose a valid kick-off time.", match.id);
          return Promise.resolve(false);
        }
        return run(
          () =>
            tournaments.schedule(detail.id, match.id, {
              ...(converted ? { scheduledAt: converted.iso } : {}),
              ...(venue !== undefined ? { venue } : {}),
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
  );

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack">
        <header className="tournament-head">
          <p className="tournaments-eyebrow">
            <Link to="/tournaments">Tournaments</Link> · {formatLabel(detail.format)} ·{" "}
            {competitionLabel(detail.competition)}
          </p>
          <h1>{detail.name}</h1>
          <p className="tournament-head__meta">
            <span
              className={`tournament-head__status tournament-head__status--${statusTone(detail.status)}`}
            >
              {statusLabel(detail.status)}
            </span>
            <span>
              <TeamPeopleIcon /> {detail.acceptedTeams} of {detail.maxTeams} teams
            </span>
          </p>
          {detail.venue ? (
            <p className="muted">
              {detail.venue.kind === "ADDRESS"
                ? detail.venue.address
                : detail.venue.kind === "PITCH"
                  ? `${detail.venue.name} · ${venueCopy.notBooked}`
                  : `${venueCopy.community} · ${detail.venue.name}`}
            </p>
          ) : null}
          {detail.description ? <p className="muted">{detail.description}</p> : null}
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

        {focused ? (
          <>
            <Link className="tournament-back" to={back.returnTo} state={back.returnState}>
              ‹ Back to {backLabel}
            </Link>
          </>
        ) : (
          <nav className="teams-tabs" aria-label="Tournament sections">
            {(detail.competition === "LEAGUE"
              ? (["table", "matchday", "fixtures", "teams"] as const)
              : (["bracket", "matchday", "fixtures", "teams"] as const)
            ).map((key) => (
              <button
                key={key}
                type="button"
                className={activeTab === key ? "teams-tab active" : "teams-tab"}
                aria-pressed={activeTab === key}
                onClick={() => setTab(key)}
              >
                {key === "bracket"
                  ? "Bracket"
                  : key === "table"
                    ? "Table"
                    : key === "matchday"
                      ? "Matchday"
                      : key === "fixtures"
                        ? "Fixtures"
                        : "Teams"}
              </button>
            ))}
          </nav>
        )}

        <div aria-live="polite">
          {notice ? <div className="success-box">{notice}</div> : null}
          {error && errorScope === null ? <div className="error-box">{error}</div> : null}
          {stale ? (
            <button type="button" className="hooma-outline-control hooma-action" onClick={reload}>
              Reload
            </button>
          ) : null}
        </div>

        {focused ? (
          <ul className="tournaments-matches">
            <li>{fixtureCard(focused)}</li>
          </ul>
        ) : matchId ? (
          <p className="error-box" role="alert">
            This fixture is not part of this tournament.
          </p>
        ) : activeTab === "table" ? (
          <TournamentStandings standings={detail.standings} entries={detail.entries} />
        ) : activeTab === "bracket" ? (
          <TournamentBracket
            detail={detail}
            activeRound={activeRound}
            onRound={setRound}
            onOpenFull={openFullBracket}
            onOpenFixture={openFixture}
          />
        ) : activeTab === "matchday" ? (
          <TournamentMatchday
            detail={detail}
            onOpen={(match) =>
              openFixture({
                to: `${detailHref}/matches/${encodeURIComponent(match.id)}`,
                returnTo: detailHref,
                returnState: { tab: "matchday", scrollY: window.scrollY },
              })
            }
          />
        ) : activeTab === "fixtures" ? (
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
                      {fixtureRoundLabel(number, rounds.length, detail.competition)}
                    </button>
                  ))}
                </nav>
              ) : null}
              <ul className="tournaments-matches">
                {shownMatches.map((match) => (
                  <li key={match.id}>{fixtureCard(match)}</li>
                ))}
              </ul>
            </>
          )
        ) : (
          <TournamentEntries
            detail={detail}
            tournaments={tournaments}
            loadManagedTeams={loadManagedTeams}
            searchInviteTeams={searchInviteTeams}
            focusEntryId={invitationEntry}
            busy={busy}
            run={run}
          />
        )}

        {!focused && detail.isOrganizer && open ? (
          <section className="panel tournaments-form" aria-label="Organizer">
            <p className="muted">
              {pending.length > 0
                ? `Decide ${pending.length} pending ${pending.length === 1 ? "entry" : "entries"} before starting.`
                : isLeague
                  ? "Every accepted team plays the other teams in the round robin."
                  : "Teams are seeded in the order they entered; top seeds get byes when the field is not a power of two."}
            </p>
            <TournamentDrawPreview
              detail={detail}
              tournaments={tournaments}
              busy={busy}
              run={run}
              fail={(message) => fail(message)}
            />
          </section>
        ) : null}
        {!focused && detail.isOrganizer && (open || detail.status === "IN_PROGRESS") ? (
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
