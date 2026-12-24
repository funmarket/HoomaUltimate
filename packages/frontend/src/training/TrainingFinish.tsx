import { useState } from "react";
import type { TrainingApi } from "./training-api";
import { plural, resultParts } from "./training-plans";
import type { TrainingRunState } from "./training-run";
import { keepSave, sendSave, waitingKeys, type TrainingSave } from "./training-store";
import { TrainingScreen } from "./TrainingScreen";

type SaveState = "IDLE" | "SAVING" | "SAVED" | "WAITING";

/** What was done, and whether to keep it. */
export function TrainingFinish({
  run,
  userId,
  api,
  sendWaiting,
  open,
  onSaved,
  onClose,
  onDone,
}: {
  readonly run: TrainingRunState;
  readonly userId: string;
  readonly api: TrainingApi;
  readonly sendWaiting: () => Promise<string | null>;
  readonly open: boolean;
  readonly onSaved: () => void;
  /** Leaves without deciding: the training is offered again next time. */
  readonly onClose: () => void;
  /** Saved, or not wanted. */
  readonly onDone: () => void;
}) {
  const [state, setState] = useState<SaveState>("IDLE");
  const [error, setError] = useState("");
  const { name, items, rounds } = run.plan;
  const endedAt = run.endedAt ?? run.lastAt;
  const minutes = Math.max(1, Math.round((endedAt - run.startedAt) / 60_000));
  const parts = resultParts({ items, results: [...run.results] });
  const settled = state === "SAVED" || state === "WAITING";

  async function save() {
    if (state !== "IDLE") return;
    setState("SAVING");
    setError("");
    const session: TrainingSave = {
      kind: "SESSION",
      body: {
        idempotencyKey: run.key,
        name,
        items,
        rounds,
        startedAt: new Date(run.startedAt).toISOString(),
        endedAt: new Date(endedAt).toISOString(),
        results: [...run.results],
      },
    };
    try {
      if (keepSave(userId, session)) {
        const refused = await sendWaiting();
        if (refused) throw new Error(refused);
      } else await sendSave(api, session);
      setState(waitingKeys(userId).some((key) => key.endsWith(run.key)) ? "WAITING" : "SAVED");
      onSaved();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Your training was not saved. Try again.",
      );
      setState("IDLE");
    }
  }

  return (
    <TrainingScreen
      open={open}
      onClose={onClose}
      title={parts.length ? "Well done" : "Nothing was counted"}
      actions={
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
          {settled || !parts.length ? (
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
      }
    >
      {parts.length ? (
        <>
          <p className="training-total">
            <strong>{minutes}</strong> {minutes === 1 ? "minute" : "minutes"}
          </p>
          <dl className="training-done">
            {parts.map((part) => (
              <div key={part.name}>
                <dt>{part.name}</dt>
                <dd>{part.done}</dd>
              </div>
            ))}
          </dl>
          <p className="play-hint">
            {name}, {plural(new Set(run.results.map(({ round }) => round)).size, "round")} of{" "}
            {rounds}
          </p>
        </>
      ) : (
        <p className="play-hint">There is nothing to save from this training.</p>
      )}
    </TrainingScreen>
  );
}
