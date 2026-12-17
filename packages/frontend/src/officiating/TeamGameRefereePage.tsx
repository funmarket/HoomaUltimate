import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRefereeBoardApi, createTeamGameOfficiatingApi } from "./api";
import { RefereeBoardPanel } from "./RefereeBoardPanel";

type SetupCommand = TeamGameOfficiatingSetup extends infer Command
  ? Command extends { expectedRevision: number }
    ? Omit<Command, "expectedRevision">
    : never
  : never;

export function TeamGameRefereePage({ gameId }: { readonly gameId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const viewer = useIdentityScope();
  const setupApi = useMemo(
    () => createTeamGameOfficiatingApi(transport, gameId),
    [transport, gameId],
  );
  const boardApi = useMemo(
    () => createRefereeBoardApi(transport, "TEAM_GAME"),
    [transport],
  );
  const [state, setState] = useState<TeamGameOfficiatingSetupState | null>(
    null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [refereeUsername, setRefereeUsername] = useState("");
  const [referees, setReferees] = useState<
    Array<{ username: string; displayName: string; photoUrl: string | null }>
  >([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [reason, setReason] = useState("");
  const pending = useRef(false);
  const scope = useRef(viewer);
  scope.current = viewer;

  useEffect(() => {
    if (!viewer) return;
    const controller = new AbortController();
    void setupApi.state(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setState(result);
          setError("");
        }
      },
      (failure: unknown) => {
        if (!controller.signal.aborted)
          setError(protectedError(failure, "Unable to load officiating"));
      },
    );
    return () => controller.abort();
  }, [viewer, refresh, setupApi, protectedError]);

  async function apply(command: SetupCommand) {
    if (!state || pending.current || !viewer) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await setupApi.apply({
        ...command,
        expectedRevision: state.revision,
      });
      if (scope.current === viewer) {
        setState(result);
        setReason("");
      }
    } catch (failure) {
      if (scope.current === viewer)
        setError(protectedError(failure, "Unable to update officiating"));
    } finally {
      pending.current = false;
      if (scope.current === viewer) setBusy(false);
    }
  }

  useEffect(() => {
    if (!viewer || !state?.canStartSetup) return;
    const controller = new AbortController();
    setDirectoryLoading(true);
    setDirectoryError("");
    void boardApi
      .refereeDirectory(undefined, controller.signal)
      .then(
        (page) => {
          if (!controller.signal.aborted) setReferees(page.items);
        },
        (failure: unknown) => {
          if (!controller.signal.aborted)
            setDirectoryError(
              protectedError(failure, "Unable to load opted-in referees"),
            );
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setDirectoryLoading(false);
      });
    return () => controller.abort();
  }, [viewer, state?.canStartSetup, boardApi, protectedError]);

  function submitProposal(event: FormEvent) {
    event.preventDefault();
    void apply({
      command: "PROPOSE",
      refereeUsername: refereeUsername.trim(),
      reviewerUserId: reviewer.trim(),
    });
  }

  const agreed = state?.agreed.HOME && state.agreed.AWAY;
  const side = state?.coachSide;
  const pendingOtherSide =
    side &&
    state &&
    !state.agreed[side] &&
    (state.agreed.HOME || state.agreed.AWAY);
  const canShowBoard =
    agreed &&
    state &&
    (state.status !== "CLOSED" || (state.ready.HOME && state.ready.AWAY));

  return (
    <div className="hooma-lane--content">
      <section
        className="referee-board-panel"
        aria-labelledby="team-game-referee-heading"
      >
        <a
          href={side ? `/teams/games/${encodeURIComponent(gameId)}` : "/teams"}
        >
          {side ? "← Match" : "← Teams"}
        </a>
        <h1 id="team-game-referee-heading">Referee Board</h1>
        {!viewer ? <p>Sign in to open officiating for this match.</p> : null}
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        {viewer ? (
          <button
            className="referee-board-panel__action"
            type="button"
            disabled={busy}
            onClick={() => setRefresh((value) => value + 1)}
          >
            Refresh officiating
          </button>
        ) : null}
        {viewer && !state && !error ? (
          <p role="status">Loading officiating…</p>
        ) : null}
        {state ? (
          <>
            {state.status === "SETUP" ? (
              <p>
                Coach consent · Home{" "}
                {state.agreed.HOME ? "approved" : "pending"} · Away{" "}
                {state.agreed.AWAY ? "approved" : "pending"}
              </p>
            ) : null}
            {state.status === "SETUP" && agreed ? (
              <p>
                Lineups · Home {state.ready.HOME ? "ready" : "pending"} · Away{" "}
                {state.ready.AWAY ? "ready" : "pending"}
              </p>
            ) : null}
            {state.canStartSetup ? (
              <form onSubmit={submitProposal} className="team-match__composer">
                <label>
                  Select an opted-in referee
                  <select
                    required
                    value={refereeUsername}
                    disabled={directoryLoading || referees.length === 0}
                    onChange={(event) => setRefereeUsername(event.target.value)}
                  >
                    <option value="">
                      {directoryLoading
                        ? "Loading referees…"
                        : "Choose a referee"}
                    </option>
                    {referees.map((item) => (
                      <option key={item.username} value={item.username}>
                        {item.displayName} · @{item.username}
                      </option>
                    ))}
                  </select>
                </label>
                {directoryError ? <p role="alert">{directoryError}</p> : null}
                <label>
                  Independent reviewer HOOMA user ID
                  <input
                    required
                    maxLength={64}
                    value={reviewer}
                    onChange={(event) => setReviewer(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="referee-board-panel__action"
                  disabled={busy}
                >
                  Propose officials
                </button>
              </form>
            ) : null}
            {state.status === "SETUP" && state.refereeUserId ? (
              <p>
                Proposed referee: {state.refereeUserId} · Reviewer:{" "}
                {state.reviewerUserId}
              </p>
            ) : null}
            {state.canStartSetup && pendingOtherSide ? (
              <button
                type="button"
                className="referee-board-panel__action"
                disabled={busy}
                onClick={() => void apply({ command: "APPROVE" })}
              >
                Approve officials and tracked officiating
              </button>
            ) : null}
            {side && state.status === "SETUP" && state.agreed[side] ? (
              <button
                type="button"
                className="referee-board-panel__action"
                disabled={busy}
                onClick={() => void apply({ command: "WITHDRAW" })}
              >
                Withdraw from tracked officiating
              </button>
            ) : null}
            {state.canReady && side && !state.ready[side] ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void apply({ command: "READY" })}
              >
                Confirm published lineup
              </button>
            ) : null}
            {state.canReplaceReviewer ? (
              <form
                className="team-match__composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void apply({
                    command: "PROPOSE_REVIEWER",
                    reviewerUserId: reviewer.trim(),
                  });
                }}
              >
                <label>
                  Replacement reviewer HOOMA user ID
                  <input
                    required
                    maxLength={64}
                    value={reviewer}
                    onChange={(event) => setReviewer(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="referee-board-panel__action"
                  disabled={busy}
                >
                  Propose replacement reviewer
                </button>
              </form>
            ) : null}
            {state.canReplaceReviewer &&
            state.replacement &&
            state.replacement.side !== side ? (
              <button
                type="button"
                className="referee-board-panel__action"
                disabled={busy}
                onClick={() => void apply({ command: "APPROVE_REVIEWER" })}
              >
                Approve replacement {state.replacement.reviewerUserId}
              </button>
            ) : null}
            {state.abandonment ? (
              <p>Closure requested: {state.abandonment.requestReason}</p>
            ) : null}
            {state.status === "ABANDONED" ? (
              <p role="status">
                Match abandoned. No official result.{" "}
                {state.abandonment?.closeReason}
              </p>
            ) : null}
            {state.canRequestAbandon || state.canCloseAbandoned ? (
              <form
                className="team-match__composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void apply({
                    command: state.canCloseAbandoned
                      ? "CLOSE_ABANDON"
                      : "REQUEST_ABANDON",
                    reason: reason.trim(),
                  });
                }}
              >
                <label>
                  Reason
                  <textarea
                    required
                    minLength={3}
                    maxLength={300}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="referee-board-panel__action"
                  disabled={busy}
                >
                  {state.canCloseAbandoned
                    ? "Close as abandoned"
                    : "Request abandoned closure"}
                </button>
              </form>
            ) : null}
            {canShowBoard ? (
              <RefereeBoardPanel
                api={boardApi}
                teamGameKickoffReady={state.canKickoff}
                onSetupChanged={() => setRefresh((value) => value + 1)}
                tournamentId={gameId}
                matchId={gameId}
              />
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
