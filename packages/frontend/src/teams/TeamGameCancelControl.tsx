import { useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi } from "./team-game-api";

/** A Team Coach cancels a game that has not started. The server decides who may and when. */
export function TeamGameCancelControl({
  gameId,
  onCancelled,
}: {
  gameId: string;
  onCancelled: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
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
      setError(protectedError(reason, "Unable to cancel the game"));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="team-matchday" aria-label="Cancel game">
      {confirming ? (
        <div className="team-matchday__actions">
          <p>Cancel this game for both Teams? Pending proposals and invitations are closed.</p>
          <button type="button" disabled={busy} onClick={() => void cancel()}>
            Confirm cancel
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)}>
            Keep game
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          Cancel game
        </button>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
