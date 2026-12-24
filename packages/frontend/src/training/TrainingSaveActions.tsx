import type { TrainingSessionCreate } from "@hooma/contracts/training";
import { useState } from "react";
import type { TrainingApi } from "./training-api";
import { keepSave, sendSave, waitingKeys, type TrainingSave } from "./training-store";

type SaveState = "IDLE" | "SAVING" | "SAVED" | "WAITING";

/** Save or not, under what was done. A save goes to the phone first, so no signal loses it. */
export function TrainingSaveActions({
  body,
  userId,
  api,
  sendWaiting,
  onSaved,
  onDone,
}: {
  /** What would be saved; null when there is nothing. */
  readonly body: TrainingSessionCreate | null;
  readonly userId: string;
  readonly api: TrainingApi;
  readonly sendWaiting: () => Promise<string | null>;
  readonly onSaved: () => void;
  /** Saved, or not wanted. */
  readonly onDone: () => void;
}) {
  const [state, setState] = useState<SaveState>("IDLE");
  const [error, setError] = useState("");
  const settled = state === "SAVED" || state === "WAITING";

  async function save() {
    if (state !== "IDLE" || !body) return;
    setState("SAVING");
    setError("");
    const session: TrainingSave = { kind: "SESSION", body };
    try {
      if (keepSave(userId, session)) {
        const refused = await sendWaiting();
        if (refused) throw new Error(refused);
      } else await sendSave(api, session);
      const waiting = waitingKeys(userId).some((key) => key.endsWith(body.idempotencyKey));
      setState(waiting ? "WAITING" : "SAVED");
      onSaved();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Your training was not saved. Try again.",
      );
      setState("IDLE");
    }
  }

  return (
    <>
      {error ? (
        <p role="alert" className="play-steps__notice error">
          {error}
        </p>
      ) : null}
      {settled ? (
        <p role="status" className="play-steps__notice">
          {state === "SAVED"
            ? "Saved. Only you can see it."
            : "Saved on this phone. It is sent when you are back online."}
        </p>
      ) : null}
      {settled || !body ? (
        <button type="button" className="play-steps__action" onClick={onDone}>
          Close
        </button>
      ) : (
        <>
          <button
            type="button"
            className="play-steps__action"
            disabled={state === "SAVING"}
            aria-busy={state === "SAVING"}
            onClick={() => void save()}
          >
            {state === "SAVING" ? "Saving" : "Save training"}
          </button>
          <button
            type="button"
            className="play-steps__skip"
            disabled={state === "SAVING"}
            onClick={onDone}
          >
            Do not save
          </button>
        </>
      )}
    </>
  );
}
