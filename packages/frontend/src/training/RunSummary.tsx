import { TrackDrawing } from "../maps/TrackDrawing";
import type { TrainingApi } from "./training-api";
import { partMissing, runName, runSession, type OutdoorRun } from "./run-session";
import { averagePace, clockText, kilometres, paceText } from "./run-text";
import { TrainingSaveActions } from "./TrainingSaveActions";
import { TrainingScreen } from "./TrainingScreen";

/** What was run, and whether to keep it. */
export function RunSummary({
  run,
  userId,
  api,
  sendWaiting,
  open,
  onSaved,
  onClose,
  onDone,
}: {
  readonly run: OutdoorRun;
  readonly userId: string;
  readonly api: TrainingApi;
  readonly sendWaiting: () => Promise<string | null>;
  readonly open: boolean;
  readonly onSaved: () => void;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const body = runSession(run);
  const { distanceMeters, segments, splitSeconds } = run.track;
  const pace = averagePace(splitSeconds);
  return (
    <TrainingScreen
      open={open}
      onClose={onClose}
      title={body ? "Well done" : "Nothing was counted"}
      actions={
        <TrainingSaveActions
          body={body}
          userId={userId}
          api={api}
          sendWaiting={sendWaiting}
          onSaved={onSaved}
          onDone={onDone}
        />
      }
    >
      {body ? (
        <>
          <p className="training-total">
            <strong>
              {distanceMeters ? kilometres(distanceMeters) : clockText(body.results[0]!.value)}
            </strong>
          </p>
          <dl className="training-done">
            {distanceMeters ? (
              <div>
                <dt>Time</dt>
                <dd>{clockText(body.results[0]!.value)}</dd>
              </div>
            ) : null}
            {pace ? (
              <div>
                <dt>Average pace</dt>
                <dd>{paceText(pace)}</dd>
              </div>
            ) : null}
            {splitSeconds.map((value, index) => (
              <div key={index}>
                <dt>Kilometre {index + 1}</dt>
                <dd>{clockText(value)}</dd>
              </div>
            ))}
          </dl>
          {!distanceMeters ? (
            <p className="play-hint">The distance was not measured.</p>
          ) : partMissing(run) ? (
            <p className="play-hint">
              Part of this run was not measured, so you ran further than it says.
            </p>
          ) : null}
          {segments.some((segment) => segment.length > 1) ? (
            <TrackDrawing label="Your route" segments={segments} />
          ) : null}
          <p className="play-hint">{runName(run)}. The route stays on this phone.</p>
        </>
      ) : (
        <p className="play-hint">There is nothing to save from this run.</p>
      )}
    </TrainingScreen>
  );
}
