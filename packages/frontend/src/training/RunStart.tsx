import { useState } from "react";
import { PlayChoices } from "../events/PlayChoices";
import { PlayStepper } from "../events/PlayStepper";
import { FIRST_5K } from "./run-plan";
import { RUNS_A_WEEK, type PlannedRun } from "./run-session";
import { seconds } from "./training-plans";
import { TrainingScreen } from "./TrainingScreen";

/** "Walk 5 min. Then 8 times: run 1 min, walk 1 min 30 s. Walk 5 min home. 30 min in all." */
function weekText(week: number): string {
  const legs = FIRST_5K[week - 1]!;
  const runs = legs.filter(({ kind }) => kind === "RUN");
  const run = `run ${seconds(runs[0]!.seconds)}`;
  const total = legs.reduce((sum, leg) => sum + leg.seconds, 0);
  return [
    `Walk ${seconds(legs[0]!.seconds)}.`,
    runs.length > 1
      ? `Then ${runs.length} times: ${run}, walk ${seconds(legs[2]!.seconds)}.`
      : `Then ${run}.`,
    `Walk ${seconds(legs[0]!.seconds)} to finish. About ${Math.round(total / 60)} min in all.`,
  ].join(" ");
}

/** Free or planned, and off. */
export function RunStart({
  next,
  open,
  onClose,
  onStart,
}: {
  readonly next: PlannedRun | null;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onStart: (planned: PlannedRun | null) => void;
}) {
  const [kind, setKind] = useState(next ? "PLAN" : "FREE");
  const [week, setWeek] = useState(String(next?.week ?? 1));
  const [run, setRun] = useState(String(next?.run ?? 1));
  const chosen = Number(week);
  const known = Number.isInteger(chosen) && chosen >= 1 && chosen <= FIRST_5K.length;
  return (
    <TrainingScreen
      open={open}
      onClose={onClose}
      title="Run outdoors"
      actions={
        <button
          type="button"
          className="play-steps__action"
          disabled={kind === "PLAN" && !known}
          onClick={() => onStart(kind === "PLAN" ? { week: chosen, run: Number(run) } : null)}
        >
          Start run
        </button>
      }
    >
      <PlayChoices
        legend="Which run"
        name="run-kind"
        layout="joined"
        value={kind}
        onChange={setKind}
        options={[
          { value: "FREE", label: "Free run" },
          { value: "PLAN", label: "First 5 km" },
        ]}
      />
      {kind === "PLAN" ? (
        <>
          <PlayStepper
            label="Week"
            min={1}
            max={FIRST_5K.length}
            required
            value={week}
            onChange={setWeek}
          >
            {known ? weekText(chosen) : `Choose week 1 to ${FIRST_5K.length}.`}
          </PlayStepper>
          <PlayChoices
            legend="Run of the week"
            name="run-of-week"
            layout="joined"
            value={run}
            onChange={setRun}
            options={Array.from({ length: RUNS_A_WEEK }, (_, i) => ({
              value: String(i + 1),
              label: String(i + 1),
            }))}
          />
        </>
      ) : null}
      <p className="play-hint">
        Keep HOOMA open: a locked phone counts the time but not the distance. Your route stays on
        this phone.
      </p>
    </TrainingScreen>
  );
}
