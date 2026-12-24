import { TrainingScreen } from "./TrainingScreen";

/** Shown when a training was left without ending it, for example because the phone closed the app. */
export function TrainingResume({
  name,
  startedAt,
  open,
  onClose,
  onCarryOn,
  onFinish,
  onDrop,
}: {
  readonly name: string;
  readonly startedAt: number;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCarryOn: () => void;
  readonly onFinish: () => void;
  readonly onDrop: () => void;
}) {
  const started = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(startedAt);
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
          <button type="button" className="play-steps__skip" onClick={onFinish}>
            End it where I stopped
          </button>
          <button type="button" className="play-steps__skip" onClick={onDrop}>
            Throw it away
          </button>
        </>
      }
    >
      <p className="play-hint">
        {name}, started {started}.
      </p>
    </TrainingScreen>
  );
}
