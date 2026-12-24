import { useEffect, useRef, useState } from "react";
import { useFlowScreen } from "../events/use-flow-screen";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { EXERCISES, nextSwap } from "./exercises";
import { ExerciseFigure } from "./figure/ExerciseFigure";
import { fetchPoses } from "./figure/poses";
import { readPreferences } from "./training-preferences";
import { itemName, seconds } from "./training-plans";
import { clockText } from "./run-text";
import { elapsedMs } from "./training-clock";
import {
  addTime,
  canSwap,
  count,
  currentItem,
  currentStep,
  finishRun,
  nextStep,
  remainingSeconds,
  runSteps,
  stepDone,
  swapItem,
  tickRun,
  toggleClock,
  type TrainingRunState,
} from "./training-run";
import { useScreenAwake, useTone } from "./use-run-device";

/** The training itself: one large number, and most of the screen is the button. */
export function TrainingRun({
  run,
  open,
  onChange,
  onClose,
}: {
  readonly run: TrainingRunState;
  readonly open: boolean;
  readonly onChange: (next: TrainingRunState) => void;
  readonly onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [{ person }] = useState(readPreferences);
  const latest = useRef(run);
  latest.current = run;
  const change = useRef(onChange);
  change.current = onChange;
  const tone = useTone();
  useDismissibleLayer(() => {
    apply({ ...latest.current, lastAt: Date.now() });
    onClose();
  }, open);
  useFlowScreen(open);
  useScreenAwake(open);

  function apply(next: TrainingRunState) {
    if (next === latest.current) return;
    latest.current = next;
    setNow(Date.now());
    change.current(next);
  }

  useEffect(() => {
    if (!open) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const next = tickRun(latest.current, time);
      if (next === latest.current) return;
      tone.play();
      navigator.vibrate?.(200);
      apply(next);
    };
    tick();
    const timer = setInterval(tick, 250);
    const visibility = () => {
      if (document.visibilityState === "visible") tick();
      // Remember when the athlete was last here, in case the phone closes the app.
      else apply({ ...latest.current, lastAt: Date.now() });
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [open]);

  useEffect(() => fetchPoses(run.plan.items, person), [run.plan.items, person]);

  const step = currentStep(run);
  if (!step) return null;
  const item = currentItem(run);
  const steps = runSteps(run);
  const following = steps[run.step + 1];
  const counted = item?.mode === "REPS";
  const paused = run.clock.since === null;
  const left = remainingSeconds(run, now);
  const elapsed = Math.floor(elapsedMs(run.clock, now) / 1000);
  // While resting, what comes next can already be seen.
  const shown = item ?? (following ? run.plan.items[following.itemIndex ?? 0]! : null);
  const tip = item && item.exercise !== "CUSTOM" ? EXERCISES[item.exercise]?.tip : undefined;
  const swap =
    item && canSwap(run)
      ? nextSwap(
          item.exercise,
          run.plan.items.map(({ exercise }) => exercise),
        )
      : null;
  const name = item ? itemName(item) : "Rest";
  const goal = counted
    ? `of ${item.target}`
    : paused
      ? "Paused"
      : item?.mode === "STOPWATCH"
        ? "Stopwatch"
        : item
          ? `of ${seconds(item.target! + run.extra)}`
          : "Breathe";
  const hint = counted ? "Tap anywhere to count" : `Tap to ${paused ? "carry on" : "pause"}`;

  function tap() {
    tone.unlock();
    const time = Date.now();
    if (counted) navigator.vibrate?.(12);
    apply(counted ? count(latest.current, 1, time) : toggleClock(latest.current, time));
  }

  return (
    <div className={`play-steps training-run${item ? "" : " training-run--rest"}`}>
      <div className="training-run__top">
        <button type="button" onClick={() => apply(finishRun(latest.current, Date.now()))}>
          End
        </button>
        <span>
          Round {step.round + 1} of {run.plan.rounds}
        </span>
        <button type="button" onClick={() => apply(nextStep(latest.current, Date.now()))}>
          Skip
        </button>
      </div>
      <div className="training-run__bar" aria-hidden="true">
        <i style={{ inlineSize: `${(run.step / steps.length) * 100}%` }} />
      </div>
      <p className="play-hidden" role="status">
        {name}
      </p>
      <button
        type="button"
        className="training-run__pad"
        onClick={tap}
        aria-label={`${name}. ${hint}`}
      >
        {shown ? (
          <span className="training-run__figure">
            <ExerciseFigure
              exercise={shown.exercise}
              person={person}
              moving={open && !(item && paused)}
            />
          </span>
        ) : null}
        <span className="training-run__name">{name}</span>
        {tip ? <small>{tip}</small> : null}
        <span className="training-run__number" data-long={!counted && (left ?? elapsed) >= 3600}>
          {counted ? run.count : clockText(left ?? elapsed)}
        </span>
        <span>{goal}</span>
        <small>{hint}</small>
      </button>
      <div className="training-run__next">
        <span>
          {following
            ? `Next: ${following.kind === "REST" ? "rest" : itemName(run.plan.items[following.itemIndex]!)}`
            : "Last one"}
        </span>
        {swap ? (
          <button type="button" onClick={() => apply(swapItem(latest.current, swap, Date.now()))}>
            Swap for {EXERCISES[swap].name}
          </button>
        ) : null}
      </div>
      <div className="training-run__foot">
        {counted ? (
          <button
            type="button"
            disabled={run.count === 0}
            onClick={() => apply(count(latest.current, -1, Date.now()))}
          >
            Take one off
          </button>
        ) : item?.mode === "STOPWATCH" ? (
          <button type="button" onClick={tap}>
            {paused ? "Carry on" : "Pause"}
          </button>
        ) : (
          <button type="button" onClick={() => apply(addTime(latest.current, 15, Date.now()))}>
            Add 15 s
          </button>
        )}
        <button
          type="button"
          className="training-run__go"
          onClick={() => {
            tone.unlock();
            apply(stepDone(latest.current, Date.now()));
          }}
        >
          {counted && run.count === 0 ? `All ${item.target} done` : item ? "Done" : "Skip rest"}
        </button>
      </div>
    </div>
  );
}
