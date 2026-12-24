import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { readHireCandidate } from "./referee-hire-path";
import type {
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import "../forms/hooma-form.css";
import "./referee-appointment.css";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRefereeBoardApi, createTeamGameOfficiatingApi } from "./api";
import { useTeamsFailure, useTeamsText } from "../teams/use-teams-text";
import { MatchRefereeCandidates } from "./MatchRefereeCandidates";
import { RefereeBoardPanel } from "./RefereeBoardPanel";

type SetupCommand = TeamGameOfficiatingSetup extends infer Command
  ? Command extends { expectedRevision: number }
    ? Omit<Command, "expectedRevision">
    : never
  : never;

export function TeamGameRefereePage({ gameId }: { readonly gameId: string }) {
  const candidate = readHireCandidate(useLocation().search);
  return (
    <TeamGameRefereeWorkspace
      key={`${gameId}:${candidate ?? ""}`}
      gameId={gameId}
      candidate={candidate}
    />
  );
}

function TeamGameRefereeWorkspace({
  gameId,
  candidate,
}: {
  gameId: string;
  candidate?: string | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const t = useTeamsText();
  const failed = useTeamsFailure();
  const viewer = useIdentityScope();
  const setupApi = useMemo(
    () => createTeamGameOfficiatingApi(transport, gameId),
    [transport, gameId],
  );
  const boardApi = useMemo(() => createRefereeBoardApi(transport, "TEAM_GAME"), [transport]);
  const [state, setState] = useState<TeamGameOfficiatingSetupState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [refereeUsername, setRefereeUsername] = useState(candidate ?? "");
  const [referees, setReferees] = useState<
    Array<{ username: string; displayName: string; photoUrl: string | null }>
  >([]);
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
        if (!controller.signal.aborted) setError(failed(failure, "officialsLoadFailed"));
      },
    );
    return () => controller.abort();
  }, [viewer, refresh, setupApi, failed]);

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
      if (scope.current === viewer) setError(failed(failure, "officialsUpdateFailed"));
    } finally {
      pending.current = false;
      if (scope.current === viewer) setBusy(false);
    }
  }

  useEffect(() => {
    if (!viewer || !(state?.canStartSetup || state?.canReplaceReviewer)) return;
    const controller = new AbortController();
    setDirectoryError("");
    void boardApi.refereeDirectory(undefined, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setReferees(page.items);
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setDirectoryError(failed(failure, "officialsListFailed"));
      },
    );
    return () => controller.abort();
  }, [viewer, state?.canStartSetup, state?.canReplaceReviewer, boardApi, failed]);

  function submitProposal(event: FormEvent) {
    event.preventDefault();
    void apply({
      command: "PROPOSE",
      refereeUsername: refereeUsername.trim(),
      reviewerUsername: reviewer.trim(),
    });
  }

  const agreed = state?.agreed.HOME && state.agreed.AWAY;
  const side = state?.coachSide;
  const pendingOtherSide =
    side && state && !state.agreed[side] && (state.agreed.HOME || state.agreed.AWAY);
  const canShowBoard =
    agreed && state && (state.status !== "CLOSED" || (state.ready.HOME && state.ready.AWAY));
  // The officials card is left out once nothing in it applies any more.
  const hasSetup =
    state &&
    (state.status === "SETUP" ||
      state.status === "ABANDONED" ||
      state.canStartSetup ||
      state.canReady ||
      state.canReplaceReviewer ||
      state.canRequestAbandon ||
      state.canCloseAbandoned ||
      state.abandonment);

  return (
    <div className="hooma-lane--content">
      <section className="referee-board-panel" aria-labelledby="team-game-referee-heading">
        <a
          className="hooma-back-link"
          href={side ? `/teams/games/${encodeURIComponent(gameId)}` : "/teams"}
        >
          <HoomaBackIcon />
          {t(side ? "officialsMatch" : "tournamentTeams")}
        </a>
        <h1 id="team-game-referee-heading" className="referee-appointment__title">
          {t("officialsBoard")}
        </h1>
        {!viewer ? <p>{t("officialsSignIn")}</p> : null}
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        {viewer ? (
          <button
            className="hooma-touch-action referee-appointment__refresh"
            type="button"
            disabled={busy}
            onClick={() => setRefresh((value) => value + 1)}
          >
            {t("officialsRefresh")}
          </button>
        ) : null}
        {viewer && !state && !error ? <p role="status">{t("officialsLoading")}</p> : null}
        <datalist id="team-game-referee-directory">
          {referees.map((item) => (
            <option key={item.username} value={item.username}>
              {item.displayName}
            </option>
          ))}
        </datalist>
        {state ? (
          <>
            {hasSetup ? (
              <section className="referee-appointment" aria-label={t("officials")}>
                <h2>{t("officials")}</h2>
                {state.status === "SETUP" ? (
                  <p>
                    {t("officialsConsent", {
                      home: t(state.agreed.HOME ? "officialsApproved" : "officialsPending"),
                      away: t(state.agreed.AWAY ? "officialsApproved" : "officialsPending"),
                    })}
                  </p>
                ) : null}
                {state.status === "SETUP" && agreed ? (
                  <p>
                    {t("officialsLineups", {
                      home: t(state.ready.HOME ? "officialsReady" : "officialsPending"),
                      away: t(state.ready.AWAY ? "officialsReady" : "officialsPending"),
                    })}
                  </p>
                ) : null}
                {state.canStartSetup ? (
                  <form onSubmit={submitProposal} className="referee-appointment__form">
                    <MatchRefereeCandidates
                      candidates={state.appointmentCandidates}
                      username={refereeUsername}
                      onChange={setRefereeUsername}
                      disabled={busy}
                    />
                    <label className="hooma-touch-field">
                      <span>{t("officialsReferee")}</span>
                      <input
                        required
                        maxLength={65}
                        list="team-game-referee-directory"
                        autoComplete="off"
                        value={refereeUsername}
                        onChange={(event) => setRefereeUsername(event.target.value)}
                        placeholder={t("officialsRefereeHint")}
                      />
                    </label>
                    {directoryError ? <p role="alert">{directoryError}</p> : null}
                    <label className="hooma-touch-field">
                      <span>{t("officialsReviewer")}</span>
                      <input
                        required
                        maxLength={65}
                        autoComplete="off"
                        list="team-game-referee-directory"
                        placeholder="@username"
                        value={reviewer}
                        onChange={(event) => setReviewer(event.target.value)}
                      />
                    </label>
                    <button
                      type="submit"
                      className="hooma-touch-action hooma-touch-action--primary"
                      disabled={busy}
                    >
                      {t("officialsPropose")}
                    </button>
                  </form>
                ) : null}
                {state.status === "SETUP" && state.refereeUserId ? (
                  <p>
                    {t("officialsProposed", {
                      referee: state.refereeName ?? t("officialsNameless"),
                      reviewer: state.reviewerName ?? t("officialsNameless"),
                    })}
                  </p>
                ) : null}
                {state.canStartSetup && pendingOtherSide ? (
                  <button
                    type="button"
                    className="hooma-touch-action hooma-touch-action--primary"
                    disabled={busy}
                    onClick={() => void apply({ command: "APPROVE" })}
                  >
                    {t("officialsApprove")}
                  </button>
                ) : null}
                {side && state.status === "SETUP" && state.agreed[side] ? (
                  <button
                    type="button"
                    className="hooma-touch-action hooma-touch-action--danger"
                    disabled={busy}
                    onClick={() => void apply({ command: "WITHDRAW" })}
                  >
                    {t("officialsWithdraw")}
                  </button>
                ) : null}
                {state.canReady && side && !state.ready[side] ? (
                  <button
                    type="button"
                    className="hooma-touch-action hooma-touch-action--primary"
                    disabled={busy}
                    onClick={() => void apply({ command: "READY" })}
                  >
                    {t("officialsConfirmLineup")}
                  </button>
                ) : null}
                {state.canReplaceReviewer ? (
                  <form
                    className="referee-appointment__form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void apply({
                        command: "PROPOSE_REVIEWER",
                        reviewerUsername: reviewer.trim(),
                      });
                    }}
                  >
                    <label className="hooma-touch-field">
                      <span>{t("officialsNewReviewer")}</span>
                      <input
                        required
                        maxLength={65}
                        autoComplete="off"
                        list="team-game-referee-directory"
                        placeholder="@username"
                        value={reviewer}
                        onChange={(event) => setReviewer(event.target.value)}
                      />
                    </label>
                    <button
                      type="submit"
                      className="hooma-touch-action hooma-touch-action--primary"
                      disabled={busy}
                    >
                      {t("officialsProposeReviewer")}
                    </button>
                  </form>
                ) : null}
                {state.canReplaceReviewer &&
                state.replacement &&
                state.replacement.side !== side ? (
                  <button
                    type="button"
                    className="hooma-touch-action hooma-touch-action--primary"
                    disabled={busy}
                    onClick={() => void apply({ command: "APPROVE_REVIEWER" })}
                  >
                    {t("officialsApproveReviewer", {
                      reviewer: state.replacement.reviewerName ?? "",
                    }).trim()}
                  </button>
                ) : null}
                {state.abandonment ? (
                  <p>{t("officialsClosure", { reason: state.abandonment.requestReason })}</p>
                ) : null}
                {state.status === "ABANDONED" ? (
                  <p role="status">
                    {t("officialsAbandoned")} {state.abandonment?.closeReason}
                  </p>
                ) : null}
                {state.canRequestAbandon || state.canCloseAbandoned ? (
                  <form
                    className="referee-appointment__form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void apply({
                        command: state.canCloseAbandoned ? "CLOSE_ABANDON" : "REQUEST_ABANDON",
                        reason: reason.trim(),
                      });
                    }}
                  >
                    <label className="hooma-touch-field">
                      <span>{t("officialsReason")}</span>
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
                      className="hooma-touch-action hooma-touch-action--danger"
                      disabled={busy}
                    >
                      {t(state.canCloseAbandoned ? "officialsClose" : "officialsRequestClose")}
                    </button>
                  </form>
                ) : null}
              </section>
            ) : null}
            {canShowBoard ? (
              <RefereeBoardPanel
                api={boardApi}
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
