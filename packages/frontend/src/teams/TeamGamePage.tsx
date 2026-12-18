import type { TeamGameSpectatorSummary } from "@hooma/contracts";
import { request } from "../http";
import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { HoomaApiError } from "../api";
import type { TeamChallengeMessageView, TeamGameDetail } from "../api";
import { useHoomaFrontend } from "../context";
import { PitchVenueDirections } from "../pitch/PitchVenueDirections";
import { friendlyDate } from "./team-format";
import { TeamGameMatchWhistlePanel } from "./TeamGameMatchWhistlePanel";
import { TeamGameTacticsPanel } from "./TeamGameTacticsPanel";

type GameState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly game: TeamGameDetail }
  | { readonly kind: "spectator"; readonly game: TeamGameSpectatorSummary }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly message: string };

const STATUS_LABEL: Record<TeamGameDetail["status"], string> = {
  SCHEDULING: "Scheduling",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  ABANDONED: "Abandoned",
};

/** Teams-owned saved match opened from Games or Coach Control; reads only, never creates a game. */
export function TeamGamePage({ gameId }: { readonly gameId: string }) {
  const { api, protectedError } = useHoomaFrontend();
  const [resolved, setResolved] = useState<{
    api: typeof api;
    gameId: string;
    state: GameState;
  } | null>(null);
  const state: GameState =
    resolved?.api === api && resolved.gameId === gameId ? resolved.state : { kind: "loading" };
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    function setState(state: GameState) {
      if (active) setResolved({ api, gameId, state });
    }
    setState({ kind: "loading" });
    void api.teams
      .game(gameId)
      .then((game) => {
        if (active) setState({ kind: "ready", game });
      })
      .catch(async (reason: unknown) => {
        if (!active) return;
        if (reason instanceof HoomaApiError && (reason.status === 404 || reason.status === 403)) {
          try {
            setState({ kind: "spectator", game: await api.teams.spectatorGame(gameId) });
          } catch (spectatorError) {
            if (
              spectatorError instanceof HoomaApiError &&
              (spectatorError.status === 404 || spectatorError.status === 403)
            ) {
              setState({ kind: "unavailable" });
            } else {
              setState({
                kind: "failed",
                message: protectedError(spectatorError, "Unable to load this match"),
              });
            }
          }
          return;
        }
        setState({
          kind: "failed",
          message: protectedError(reason, "Unable to load this match"),
        });
      });
    return () => {
      active = false;
    };
  }, [api, gameId, protectedError, attempt]);

  return (
    <div className="hooma-lane--content">
      <section className="team-match">
        <a href="/teams">← Teams</a>
        {state.kind === "loading" ? <p className="status">Loading match…</p> : null}
        {state.kind === "unavailable" ? (
          <p className="error">This match is not available to your account.</p>
        ) : null}
        {state.kind === "failed" ? (
          <div className="error-box" role="alert">
            <p>{state.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </button>
          </div>
        ) : null}
        {state.kind === "ready" ? <MatchDetails game={state.game} /> : null}
        {state.kind === "spectator" ? <SpectatorMatch game={state.game} /> : null}
      </section>
    </div>
  );
}

function SpectatorMatch({ game }: { readonly game: TeamGameSpectatorSummary }) {
  return (
    <article className="team-game-card">
      <div>
        <span className="eyebrow">{STATUS_LABEL[game.status]}</span>
        <h2>
          {game.homeTeam.name} <em>vs</em> {game.awayTeam.name}
        </h2>
        {game.officialScore ? (
          <p className="team-match__scoreline" data-sporting-status="FINAL">
            Final ·{" "}
            <strong>
              {game.officialScore.homeScore} : {game.officialScore.awayScore}
            </strong>
          </p>
        ) : null}
        <div className="team-match__facts">
          <p>{friendlyDate(game.scheduledAt)}</p>
          <p>{game.format.replaceAll("_", " ")}</p>
          {game.place ? (
            <a
              className="team-game-pitch-link"
              href={`/pitch/${encodeURIComponent(game.place.id)}`}
            >
              {game.place.name}
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

type MatchScore = {
  status: "LIVE" | "REVIEW" | "INTERRUPTED" | "FINAL";
  score: { home: number; away: number };
};
const needsMatchScoreRefresh = (value: MatchScore | null) =>
  value === null || value.status === "LIVE" || value.status === "REVIEW";

function MatchDetails({ game }: { readonly game: TeamGameDetail }) {
  const { transport } = useHoomaFrontend();
  const load = useMemo(
    () =>
      game.challenge &&
      (game.status === "CONFIRMED" || game.status === "COMPLETED" || game.status === "ABANDONED")
        ? (signal: AbortSignal) =>
            request<MatchScore | null>(
              transport,
              `/api/v1/officiating/records/games/${encodeURIComponent(game.id)}`,
              { signal },
            )
        : null,
    [transport, game.challenge, game.status, game.id],
  );
  const sporting = useVisibleSportingRead(load, needsMatchScoreRefresh);
  const location = game.place?.name || game.venueName || game.address;
  return (
    <article className="team-game-card">
      <div>
        <span className="eyebrow">{STATUS_LABEL[game.status]}</span>
        <h2>
          {game.homeTeam.name} <em>vs</em> {game.awayTeam.name}
        </h2>
        {sporting ? (
          <p className="team-match__scoreline" data-sporting-status={sporting.status} role="status">
            {sporting.status === "FINAL"
              ? "Final"
              : sporting.status === "INTERRUPTED"
                ? "Interrupted"
                : sporting.status === "REVIEW"
                  ? "Full time · Provisional"
                  : "Live"}{" "}
            ·{" "}
            <strong>
              {sporting.score.home} : {sporting.score.away}
            </strong>
          </p>
        ) : null}
        <div className="team-match__facts">
          <p>{friendlyDate(game.scheduledAt)}</p>
          {location ? <p className="team-game-location">{location}</p> : null}
          {game.place ? (
            <a className="team-game-pitch-link" href={`/pitch/${game.place.id}`}>
              View Pitch
            </a>
          ) : null}
          {game.challenge?.message ? <p>“{game.challenge.message}”</p> : null}
        </div>
        {game.place ? <PitchVenueDirections placeId={game.place.id} /> : null}
        {game.challenge ? (
          <a
            className="team-game-pitch-link"
            href={`/teams/games/${encodeURIComponent(game.id)}/referee`}
          >
            Open Referee Board
          </a>
        ) : null}
        <TeamGameTacticsPanel key={game.id} gameId={game.id} scheduledAt={game.scheduledAt} />
        <TeamGameMatchWhistlePanel key={`${game.id}-whistle`} gameId={game.id} />
        {game.challenge ? (
          <LeaderCoordination key={game.challenge.id} challengeId={game.challenge.id} />
        ) : null}
      </div>
    </article>
  );
}

type ConversationState =
  | { readonly kind: "loading" }
  | { readonly kind: "denied" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly messages: TeamChallengeMessageView[] };

/** The writable conversation exists only after a successful authorized read of it. */
function LeaderCoordination({ challengeId }: { readonly challengeId: string }) {
  const { api, protectedError } = useHoomaFrontend();
  const [state, setState] = useState<ConversationState>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const context = useRef({ api, challengeId });
  context.current = { api, challengeId };

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    setDraft("");
    setSendError("");
    setNotice("");
    setRefreshError("");
    void api.teams
      .challengeMessages(challengeId)
      .then((messages) => {
        if (active) setState({ kind: "ready", messages });
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof HoomaApiError && (reason.status === 404 || reason.status === 403)) {
          setState({ kind: "denied" });
          return;
        }
        setState({
          kind: "failed",
          message: protectedError(reason, "Unable to load leader messages"),
        });
      });
    return () => {
      active = false;
    };
  }, [api, challengeId, protectedError, attempt]);

  async function refresh(requestApi: typeof api, requestChallengeId: string) {
    try {
      const messages = await requestApi.teams.challengeMessages(requestChallengeId);
      if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
        return;
      setState({ kind: "ready", messages });
      setRefreshError("");
    } catch {
      if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
        return;
      setRefreshError("Sent, but the conversation could not be refreshed.");
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (state.kind !== "ready" || !body || sendingRef.current) return;
    sendingRef.current = true;
    const requestApi = api;
    const requestChallengeId = challengeId;
    setSending(true);
    setSendError("");
    setNotice("");
    try {
      await requestApi.teams.sendChallengeMessage(requestChallengeId, body);
    } catch (reason) {
      if (
        context.current.api === requestApi &&
        context.current.challengeId === requestChallengeId
      ) {
        setSendError(protectedError(reason, "Unable to send message"));
        setSending(false);
      }
      sendingRef.current = false;
      return;
    }
    sendingRef.current = false;
    if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
      return;
    setDraft("");
    setNotice("Message sent.");
    setSending(false);
    await refresh(requestApi, requestChallengeId);
  }

  if (state.kind === "denied") return null;
  return (
    <section className="team-matchday" aria-labelledby="team-match-leaders">
      <h3 id="team-match-leaders">Leader coordination</h3>
      {state.kind === "loading" ? <p className="status">Checking access…</p> : null}
      {state.kind === "failed" ? (
        <div className="error-box" role="alert">
          <p>{state.message}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      ) : null}
      {state.kind === "ready" ? (
        <>
          <p className="muted">Visible only to the two Teams&apos; coaching staff.</p>
          {!state.messages.length ? <p className="muted">No messages yet.</p> : null}
          <ul className="team-match__thread">
            {state.messages.map((message) => (
              <li key={message.id}>
                <strong>
                  {message.senderTeam?.name ?? message.author?.presentation?.displayName ?? "Coach"}
                </strong>
                <p>{message.body}</p>
              </li>
            ))}
          </ul>
          {notice ? (
            <p className="success-box" role="status">
              {notice}
            </p>
          ) : null}
          {refreshError ? (
            <div className="error-box" role="alert">
              <p>{refreshError}</p>
              <button type="button" onClick={() => void refresh(api, challengeId)}>
                Refresh
              </button>
            </div>
          ) : null}
          {sendError ? (
            <p className="error" role="alert">
              {sendError}
            </p>
          ) : null}
          <form className="team-match__form" onSubmit={(event) => void send(event)}>
            <label>
              Message
              <textarea
                name="body"
                rows={3}
                maxLength={1000}
                value={draft}
                disabled={sending}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <button type="submit" disabled={sending || !draft.trim()}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}
