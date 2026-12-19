import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { HoomaApiError } from "../api";
import { useHoomaFrontend } from "../context";
import type { WhistleListItem } from "../api";
import { WhistleRoom } from "../whistle/WhistleRoom";
import { WhistleClose, WhistleDisclosure } from "../whistle/WhistleDisclosure";
import { useIdentityScope } from "../identity-scope";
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

function mergeMessages(
  loaded: MatchWhistle["messages"],
  incoming: MatchWhistle["messages"],
): MatchWhistle["messages"] {
  const byId = new Map(loaded.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
  );
}

/** Match Whistle: the temporary per-match conversation. Separate from the permanent Team Room. */
export function TeamGameMatchWhistlePanel({ gameId }: { gameId: string }) {
  const account = useIdentityScope();
  return (
    <WhistleDisclosure key={JSON.stringify([account, gameId])} label="Match Whistle">
      {({ id, close }) => <MatchWhistleContent gameId={gameId} id={id} onClose={close} />}
    </WhistleDisclosure>
  );
}

function MatchWhistleContent({
  gameId,
  id,
  onClose,
}: {
  gameId: string;
  id: string;
  onClose: () => void;
}) {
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

  const [loadingOlder, setLoadingOlder] = useState(false);

  // Refresh merges the newest page into what is already loaded (deduplicated by id) and keeps the
  // older-history cursor, so loaded history and the reading position survive a refresh or send.
  const load = useCallback(async () => {
    try {
      const page = await api.matchWhistle(gameId);
      setState((current) =>
        current.kind === "ready"
          ? {
              kind: "ready",
              whistle: {
                ...page,
                messages: mergeMessages(current.whistle.messages, page.messages),
                nextCursor: current.whistle.nextCursor,
              },
            }
          : { kind: "ready", whistle: page },
      );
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

  async function loadOlder() {
    if (state.kind !== "ready" || !state.whistle.nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    try {
      const page = await api.matchWhistle(gameId, state.whistle.nextCursor);
      setState((current) =>
        current.kind === "ready"
          ? {
              kind: "ready",
              whistle: {
                ...current.whistle,
                messages: mergeMessages(current.whistle.messages, page.messages),
                nextCursor: page.nextCursor,
              },
            }
          : current,
      );
    } catch (reason) {
      setError(protectedError(reason, "Unable to load older messages"));
    } finally {
      setLoadingOlder(false);
    }
  }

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

  return (
    <section id={id} className="team-matchday" aria-label="Match Whistle">
      <div className="whistle-heading">
        <h3>Match Whistle</h3>
        <WhistleClose onClose={onClose} />
      </div>
      {state.kind === "hidden" ? (
        <p className="muted">Match Whistle isn’t available for this account.</p>
      ) : null}
      {state.kind === "loading" && !error ? <p className="status">Loading Match Whistle…</p> : null}
      {state.kind === "unavailable" ? <p className="muted">{state.message}</p> : null}
      {state.kind === "ready" ? (
        <>
          <p className="muted">
            For both squads and managers. Open until {friendlyDate(state.whistle.closesAt)}.
          </p>
          <WhistleRoom
            items={toWhistleItems(state.whistle)}
            emptyText="No messages yet."
            hasOlder={state.whistle.nextCursor !== null}
            loadingOlder={loadingOlder}
            onLoadOlder={() => void loadOlder()}
          />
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
