import { useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi } from "./team-game-api";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** A Team Coach cancels a game that has not started. The server decides who may and when. */
export function TeamGameCancelControl({
  gameId,
  onCancelled,
}: {
  gameId: string;
  onCancelled: () => void;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await api.cancelGame(gameId);
      onCancelled();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (!confirming)
    return (
      <div className="team-game__cancel">
        <button
          type="button"
          className="hooma-outline-control hooma-outline-control--danger hooma-action"
          onClick={() => setConfirming(true)}
        >
          {t("gameCancel")}
        </button>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  return (
    <section className="team-game__panel" aria-label={t("gameCancel")}>
      <p>{t("gameCancelQuestion")}</p>
      <div className="team-game__pair">
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          {t("gameKeep")}
        </button>
        <button
          type="button"
          className="hooma-outline-control hooma-outline-control--danger hooma-action"
          disabled={busy}
          onClick={() => void cancel()}
        >
          {t("gameCancelConfirm")}
        </button>
      </div>
    </section>
  );
}
