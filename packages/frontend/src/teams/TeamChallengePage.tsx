import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { HoomaApiError } from "../api";
import type { TeamChallengeSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { friendlyDate } from "./team-format";

type ChallengeState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly challenge: TeamChallengeSummary }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly message: string };

/** Resolves a challenge link: accepted challenges open their saved match, others show a summary. */
export function TeamChallengePage({ challengeId }: { readonly challengeId: string }) {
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
      setResponseError(protectedError(reason, "Unable to respond to this challenge"));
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
      <section className="team-match">
        <a className="hooma-back-link" href="/teams/control">
          <HoomaBackIcon />
          Control Room
        </a>
        {state.kind === "loading" ? <p className="status">Loading challenge…</p> : null}
        {state.kind === "unavailable" ? (
          <p className="error">This challenge is not available to your account.</p>
        ) : null}
        {state.kind === "failed" ? (
          <div className="error-box" role="alert">
            <p>{state.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </button>
          </div>
        ) : null}
        {state.kind === "ready" ? (
          <article className="team-game-card">
            <div>
              <span className="eyebrow">{state.challenge.status}</span>
              <h2>
                {state.challenge.challengerTeam.name} <em>vs</em>{" "}
                {state.challenge.challengedTeam.name}
              </h2>
              <p>{friendlyDate(state.challenge.proposedAt)}</p>
              {state.challenge.canRespond && state.challenge.status === "PENDING" ? (
                <div className="challenge-actions">
                  <button
                    className="hooma-outline-control hooma-action hooma-outline-control--primary"
                    type="button"
                    onClick={() => void respond("accept")}
                    disabled={responding}
                  >
                    Accept challenge
                  </button>
                  <button
                    className="hooma-outline-control hooma-action hooma-outline-control--danger"
                    type="button"
                    onClick={() => void respond("decline")}
                    disabled={responding}
                  >
                    Decline challenge
                  </button>
                </div>
              ) : null}
              {responseError ? (
                <p className="error" role="alert">
                  {responseError}
                </p>
              ) : null}
              {state.challenge.status === "ACCEPTED" ? (
                <>
                  <p className="muted">The saved match is not available yet.</p>
                  <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                    Try again
                  </button>
                </>
              ) : state.challenge.status === "PENDING" ? (
                <p className="muted">A match opens here once this challenge is accepted.</p>
              ) : null}
            </div>
          </article>
        ) : null}
      </section>
    </div>
  );
}
