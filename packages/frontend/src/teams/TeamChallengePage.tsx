import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { HoomaApiError } from "../api";
import type { TeamChallengeSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { TeamChallengeCard } from "./TeamChallengeCard";
import { useTeamsText } from "./use-teams-text";

type ChallengeState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly challenge: TeamChallengeSummary }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly message: string };

/** Resolves a challenge link: accepted challenges open their saved match, others show a summary. */
export function TeamChallengePage({ challengeId }: { readonly challengeId: string }) {
  const t = useTeamsText();
  const { api, protectedError } = useHoomaFrontend();
  const [state, setState] = useState<ChallengeState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [responding, setResponding] = useState(false);
  const [responseError, setResponseError] = useState("");
  const pending = useRef(false);

  async function respond(decision: "accept" | "decline") {
    if (pending.current || state.kind !== "ready" || !state.challenge.canRespond) return;
    pending.current = true;
    setResponding(true);
    setResponseError("");
    try {
      if (decision === "accept") await api.teams.acceptChallenge(challengeId);
      else await api.teams.declineChallenge(challengeId);
      setState({ kind: "loading" });
      setAttempt((value) => value + 1);
    } catch (reason) {
      setResponseError(protectedError(reason, t("challengeRespondFailed")));
    } finally {
      pending.current = false;
      setResponding(false);
    }
  }

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    void api.teams
      .challenge(challengeId)
      .then((challenge) => {
        if (active) setState({ kind: "ready", challenge });
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof HoomaApiError && (reason.status === 404 || reason.status === 403)) {
          setState({ kind: "unavailable" });
          return;
        }
        setState({
          kind: "failed",
          message: protectedError(reason, "Unable to load this challenge"),
        });
      });
    return () => {
      active = false;
    };
  }, [api, challengeId, protectedError, attempt]);

  if (state.kind === "ready" && state.challenge.status === "ACCEPTED" && state.challenge.game?.id)
    return <Navigate replace to={`/teams/games/${encodeURIComponent(state.challenge.game.id)}`} />;

  return (
    <div className="hooma-lane--content">
      <section className="challenge-page">
        <a className="hooma-back-link" href="/teams/control">
          <HoomaBackIcon />
          {t("controlRoom")}
        </a>
        {state.kind === "loading" ? <p className="status">{t("challengeLoading")}</p> : null}
        {state.kind === "unavailable" ? <p className="error">{t("challengeUnavailable")}</p> : null}
        {state.kind === "failed" ? (
          <div className="error-box" role="alert">
            <p>{state.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {t("tryAgain")}
            </button>
          </div>
        ) : null}
        {state.kind === "ready" ? (
          <>
            <div className="challenge-list">
              <TeamChallengeCard
                challenge={state.challenge}
                {...(state.challenge.canRespond ? { eyebrow: t("challengeIncoming") } : {})}
                actions={state.challenge.canRespond ? ["accept", "decline"] : []}
                busy={responding}
                onAction={(action) => void respond(action === "accept" ? "accept" : "decline")}
              >
                {state.challenge.status === "ACCEPTED" ? (
                  <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                    {t("tryAgain")}
                  </button>
                ) : null}
              </TeamChallengeCard>
            </div>
            {responseError ? (
              <p className="error" role="alert">
                {responseError}
              </p>
            ) : null}
            {state.challenge.status === "ACCEPTED" ? (
              <p className="challenge-page__hint">{t("challengeMatchNotReady")}</p>
            ) : state.challenge.status === "PENDING" ? (
              <p className="challenge-page__hint">{t("challengeMatchLater")}</p>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
