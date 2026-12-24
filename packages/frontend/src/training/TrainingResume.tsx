import { finishRun, type TrainingRunState } from "./training-run";
import { TrainingScreen } from "./TrainingScreen";

/** Shown when a training was left without ending it, for example because the phone closed the app. */
export function TrainingResume({
  run,
  open,
  onClose,
  onCarryOn,
  onFinish,
  onDrop,
}: {
  readonly run: TrainingRunState;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCarryOn: () => void;
  readonly onFinish: (ended: TrainingRunState) => void;
  readonly onDrop: () => void;
}) {
  const started = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(run.startedAt);
  return (
    <TrainingScreen
      open={open}
      onClose={onClose}
      title="You have a training open"
      actions={
        <>
          <button type="button" className="play-steps__action" onClick={onCarryOn}>
            Carry on
          </button>
          <button
            type="button"
            className="play-steps__skip"
            onClick={() => onFinish(finishRun(run, run.lastAt))}
          >
            End it where I stopped
          </button>
          <button type="button" className="play-steps__skip" onClick={onDrop}>
            Throw it away
          </button>
        </>
      }
    >
      <p className="play-hint">
        {run.plan.name}, started {started}.
      </p>
    </TrainingScreen>
  );
}
