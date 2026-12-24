import type { TrainingApi } from "./training-api";
import { plural, resultParts } from "./training-plans";
import type { TrainingRunState } from "./training-run";
import { TrainingSaveActions } from "./TrainingSaveActions";
import { TrainingScreen } from "./TrainingScreen";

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
  const { name, items, rounds } = run.plan;
  const endedAt = run.endedAt ?? run.lastAt;
  const minutes = Math.max(1, Math.round((endedAt - run.startedAt) / 60_000));
  const parts = resultParts({ items, results: [...run.results] });
  return (
    <TrainingScreen
      open={open}
      onClose={onClose}
      title={parts.length ? "Well done" : "Nothing was counted"}
      actions={
        <TrainingSaveActions
          body={
            parts.length
              ? {
                  idempotencyKey: run.key,
                  name,
                  items,
                  rounds,
                  startedAt: new Date(run.startedAt).toISOString(),
                  endedAt: new Date(endedAt).toISOString(),
                  results: [...run.results],
                }
              : null
          }
          userId={userId}
          api={api}
          sendWaiting={sendWaiting}
          onSaved={onSaved}
          onDone={onDone}
        />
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
