import { useEffect, useRef, useState, type FormEvent } from "react";
import { HoomaApiError, type TeamChallengeMessageView } from "../api";
import { useHoomaFrontend } from "../context";
import { TeamGameComposer } from "./TeamGameComposer";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

type ConversationState =
  | { readonly kind: "loading" }
  | { readonly kind: "denied" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly messages: TeamChallengeMessageView[] };

/** The writable conversation exists only after a successful authorized read of it. */
export function TeamGameLeaderChat({ challengeId }: { readonly challengeId: string }) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { api } = useHoomaFrontend();
  const [state, setState] = useState<ConversationState>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);
  const [stale, setStale] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const context = useRef({ api, challengeId });
  context.current = { api, challengeId };

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    setDraft("");
    setSendError("");
    setSent(false);
    setStale(false);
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
          message: failure(reason, "gameLoadFailed"),
        });
      });
    return () => {
      active = false;
    };
  }, [api, challengeId, failure, attempt]);

  async function refresh(requestApi: typeof api, requestChallengeId: string) {
    try {
      const messages = await requestApi.teams.challengeMessages(requestChallengeId);
      if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
        return;
      setState({ kind: "ready", messages });
      setStale(false);
    } catch {
      if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
        return;
      setStale(true);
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
    setSent(false);
    try {
      await requestApi.teams.sendChallengeMessage(requestChallengeId, body);
    } catch (reason) {
      if (
        context.current.api === requestApi &&
        context.current.challengeId === requestChallengeId
      ) {
        setSendError(failure(reason, "gameActionFailed"));
        setSending(false);
      }
      sendingRef.current = false;
      return;
    }
    sendingRef.current = false;
    if (context.current.api !== requestApi || context.current.challengeId !== requestChallengeId)
      return;
    setDraft("");
    setSent(true);
    setSending(false);
    await refresh(requestApi, requestChallengeId);
  }

  if (state.kind === "denied") return null;
  return (
    <section className="team-game__panel" aria-labelledby="team-match-leaders">
      <h3 id="team-match-leaders">{t("gameLeaders")}</h3>
      {state.kind === "loading" ? <p>{t("gameCheckingAccess")}</p> : null}
      {state.kind === "failed" ? (
        <div className="error-box" role="alert">
          <p>{state.message}</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {t("tryAgain")}
          </button>
        </div>
      ) : null}
      {state.kind === "ready" ? (
        <>
          <p>{t("gameLeadersNote")}</p>
          {state.messages.length ? (
            <ul className="team-game__thread">
              {state.messages.map((message) => (
                <li key={message.id}>
                  <strong dir="auto">
                    {message.senderTeam?.name ??
                      message.author?.presentation?.displayName ??
                      t("coach")}
                  </strong>
                  <p dir="auto">{message.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("gameNoMessages")}</p>
          )}
          {sent ? (
            <p className="team-game__notice" role="status">
              {t("gameMessageSent")}
            </p>
          ) : null}
          {stale ? (
            <div className="error-box" role="alert">
              <p>{t("gameRefreshFailed")}</p>
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => void refresh(api, challengeId)}
              >
                {t("gameRefresh")}
              </button>
            </div>
          ) : null}
          {sendError ? (
            <p className="error" role="alert">
              {sendError}
            </p>
          ) : null}
          <TeamGameComposer
            label={t("gameMessage")}
            maxLength={1000}
            draft={draft}
            sending={sending}
            onDraft={setDraft}
            onSubmit={(event) => void send(event)}
          />
        </>
      ) : null}
    </section>
  );
}
