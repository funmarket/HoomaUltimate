import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HoomaApiError } from "../api";
import type { TeamChallengeMessageView, TeamGameDetail } from "../api";
import { useHoomaFrontend } from "../context";
import { friendlyDate } from "./team-format";

type GameState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly game: TeamGameDetail }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly message: string };

const STATUS_LABEL: Record<TeamGameDetail["status"], string> = {
  SCHEDULING: "Scheduling",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/** Teams-owned saved match opened from Games or Coach Control; reads only, never creates a game. */
export function TeamGamePage({ gameId }: { readonly gameId: string }) {
  const { api } = useHoomaFrontend();
  const [state, setState] = useState<GameState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    void api.teams
      .game(gameId)
      .then((game) => {
        if (active) setState({ kind: "ready", game });
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof HoomaApiError && (reason.status === 404 || reason.status === 403)) {
          setState({ kind: "unavailable" });
          return;
        }
        setState({
          kind: "failed",
          message: reason instanceof Error ? reason.message : "Unable to load this match",
        });
      });
    return () => {
      active = false;
    };
  }, [api, gameId, attempt]);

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
      </section>
    </div>
  );
}

function MatchDetails({ game }: { readonly game: TeamGameDetail }) {
  const location = game.place?.name || game.venueName || game.address;
  return (
    <article className="team-game-card">
      <div>
        <span className="eyebrow">{STATUS_LABEL[game.status]}</span>
        <h2>
          {game.homeTeam.name} <em>vs</em> {game.awayTeam.name}
        </h2>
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
        {game.challenge ? <LeaderCoordination challengeId={game.challenge.id} /> : null}
      </div>
    </article>
  );
}

function LeaderCoordination({ challengeId }: { readonly challengeId: string }) {
  const { api, protectedError } = useHoomaFrontend();
  const [messages, setMessages] = useState<TeamChallengeMessageView[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setMessages(await api.teams.challengeMessages(challengeId));
      setError("");
    } catch (reason) {
      if (reason instanceof HoomaApiError && (reason.status === 404 || reason.status === 403)) {
        setHidden(true);
        return;
      }
      setError(protectedError(reason, "Unable to load leader messages"));
    }
  }, [api, challengeId, protectedError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      await api.teams.sendChallengeMessage(challengeId, body);
      setDraft("");
    } catch (reason) {
      setError(protectedError(reason, "Unable to send message"));
      setSending(false);
      return;
    }
    setSending(false);
    await load();
  }

  if (hidden) return null;
  return (
    <section aria-labelledby="team-match-leaders">
      <h3 id="team-match-leaders">Leader coordination</h3>
      <p className="muted">Visible only to the two Teams&apos; coaching staff.</p>
      {messages && !messages.length ? <p className="muted">No messages yet.</p> : null}
      <ul className="team-match__thread">
        {(messages ?? []).map((message) => (
          <li key={message.id}>
            <strong>{message.author?.presentation?.displayName ?? "Coach"}</strong>
            <p>{message.body}</p>
          </li>
        ))}
      </ul>
      {error ? (
        <p className="error" role="alert">
          {error}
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
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <button type="submit" disabled={sending || !draft.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
      </form>
    </section>
  );
}
