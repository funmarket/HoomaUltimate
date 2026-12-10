import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { HoomaApiError } from "../api";
import { useHoomaFrontend } from "../context";
import type { WhistleListItem } from "../api";
import { WhistleRoom } from "../whistle/WhistleRoom";
import { createTeamGameApi, type MatchWhistle } from "./team-game-api";
import { friendlyDate } from "./team-format";

// Mirrors MATCH_WHISTLE_MAX_GRAPHEMES (@hooma/domain/matchday), which Global Whistle enforces.
const MAX_LENGTH = 1200;

/** The shared Whistle room renders the thread; only the Teams-owned lifecycle and limits differ. */
function toWhistleItems(whistle: MatchWhistle): WhistleListItem[] {
  return whistle.messages.map((message) => ({
    id: message.id,
    authorUserId: message.userId,
    body: message.body,
    createdAt: message.createdAt,
    expiresAt: whistle.closesAt,
    author: {
      presentation: {
        displayName: message.author.displayName ?? message.author.username ?? "Player",
        username: message.author.username ?? "",
        photoUrl: null,
      },
    },
  }));
}

/** Match Whistle: the temporary per-match conversation. Separate from the permanent Team Room. */
export function TeamGameMatchWhistlePanel({ gameId }: { gameId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "hidden" }
    | { kind: "unavailable"; message: string }
    | { kind: "ready"; whistle: MatchWhistle }
  >({ kind: "loading" });
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      setState({ kind: "ready", whistle: await api.matchWhistle(gameId) });
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.status === 404) setState({ kind: "hidden" });
      else if (reason instanceof HoomaApiError && reason.status === 409)
        setState({
          kind: "unavailable",
          message: protectedError(reason, "Match Whistle is closed"),
        });
      else setError(protectedError(reason, "Unable to load Match Whistle"));
    }
  }, [api, gameId, protectedError]);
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
      await api.postMatchWhistle(gameId, body);
      setDraft("");
      await load();
    } catch (reason) {
      setError(protectedError(reason, "Unable to send message"));
    } finally {
      setSending(false);
    }
  }

  if (state.kind === "hidden") return null;
  return (
    <section className="team-matchday" aria-label="Match Whistle">
      <h3>Match Whistle</h3>
      {state.kind === "loading" && !error ? <p className="status">Loading Match Whistle…</p> : null}
      {state.kind === "unavailable" ? <p className="muted">{state.message}</p> : null}
      {state.kind === "ready" ? (
        <>
          <p className="muted">
            For both squads and managers. Open until {friendlyDate(state.whistle.closesAt)}.
          </p>
          <WhistleRoom items={toWhistleItems(state.whistle)} emptyText="No messages yet." />
          <form className="team-match__form" onSubmit={(event) => void send(event)}>
            <label>
              Match message
              <textarea
                rows={3}
                maxLength={MAX_LENGTH}
                value={draft}
                disabled={sending}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <button type="submit" disabled={sending || !draft.trim()}>
              {sending ? "Sending…" : "Send to Match Whistle"}
            </button>
            <button type="button" disabled={sending} onClick={() => void load()}>
              Refresh
            </button>
          </form>
        </>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
