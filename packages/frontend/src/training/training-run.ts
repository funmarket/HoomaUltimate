import type { TrainingExercise, TrainingResult, TrainingSetInput } from "@hooma/contracts/training";
import {
  elapsedMs,
  pauseClock,
  resumeClock,
  startClock,
  type TrainingClock,
} from "./training-clock";
import { newItem } from "./training-plans";

const DAY_SECONDS = 86_400;

export type TrainingStep =
  | { readonly kind: "WORK"; readonly itemIndex: number; readonly round: number }
  | { readonly kind: "REST"; readonly itemIndex: null; readonly round: number };

/** One training in progress: plain data, stored on the phone after every change. */
export type TrainingRunState = {
  readonly key: string;
  readonly plan: TrainingSetInput;
  readonly step: number;
  readonly count: number;
  /** Seconds added to the current timer. */
  readonly extra: number;
  readonly clock: TrainingClock;
  readonly results: readonly TrainingResult[];
  readonly startedAt: number;
  readonly lastAt: number;
  readonly endedAt: number | null;
};

/** Every exercise of every round, with rest between rounds. */
export function runSteps({ plan }: Pick<TrainingRunState, "plan">): readonly TrainingStep[] {
  return Array.from({ length: plan.rounds }, (_, round): TrainingStep[] => [
    ...(round && plan.restSeconds ? [{ kind: "REST", itemIndex: null, round } as const] : []),
    ...plan.items.map((_item, itemIndex) => ({ kind: "WORK", itemIndex, round }) as const),
  ]).flat();
}

export const startRun = (plan: TrainingSetInput, key: string, now: number): TrainingRunState => ({
  key,
  plan,
  step: 0,
  count: 0,
  extra: 0,
  clock: startClock(now),
  results: [],
  startedAt: now,
  lastAt: now,
  endedAt: null,
});

export const currentStep = (run: TrainingRunState): TrainingStep | undefined =>
  run.endedAt === null ? runSteps(run)[run.step] : undefined;

export function currentItem(run: TrainingRunState) {
  const step = currentStep(run);
  return step?.kind === "WORK" ? run.plan.items[step.itemIndex]! : null;
}

/** How long the current step lasts, or null when it is counted or open-ended. */
function stepSeconds(run: TrainingRunState): number | null {
  const step = currentStep(run);
  if (!step) return null;
  if (step.kind === "REST") return run.plan.restSeconds + run.extra;
  const { mode, target } = run.plan.items[step.itemIndex]!;
  return mode === "TIME" ? target! + run.extra : null;
}

export function remainingSeconds(run: TrainingRunState, now: number): number | null {
  const seconds = stepSeconds(run);
  return seconds === null
    ? null
    : Math.max(0, Math.ceil(seconds - elapsedMs(run.clock, now) / 1000));
}

function leaveStep(run: TrainingRunState, now: number, value: number): TrainingRunState {
  const step = currentStep(run);
  if (!step) return run;
  const last = run.step + 1 >= runSteps(run).length;
  return {
    ...run,
    results:
      step.kind === "WORK" && value > 0
        ? [...run.results, { itemIndex: step.itemIndex, round: step.round, value }]
        : run.results,
    step: run.step + 1,
    count: 0,
    extra: 0,
    clock: startClock(now),
    lastAt: now,
    endedAt: last ? Math.max(run.startedAt, now) : null,
  };
}

/** What has been done so far of the exercise in hand. */
function doneSoFar(run: TrainingRunState, now: number): number {
  const item = currentItem(run);
  if (!item) return 0;
  if (item.mode === "REPS") return run.count;
  return Math.min(DAY_SECONDS, Math.floor(elapsedMs(run.clock, now) / 1000));
}

/** Moves on, keeping whatever was done. */
export const nextStep = (run: TrainingRunState, now: number): TrainingRunState =>
  leaveStep(run, now, doneSoFar(run, now));

/** The exercise is finished. Without a single tap, a counted one counts as done in full. */
export function stepDone(run: TrainingRunState, now: number): TrainingRunState {
  const item = currentItem(run);
  return leaveStep(
    run,
    now,
    item?.mode === "REPS" && run.count === 0 ? item.target! : doneSoFar(run, now),
  );
}

export function count(run: TrainingRunState, change: 1 | -1, now: number): TrainingRunState {
  const item = currentItem(run);
  if (item?.mode !== "REPS") return run;
  const next = Math.max(0, run.count + change);
  return next >= item.target!
    ? leaveStep(run, now, item.target!)
    : { ...run, count: next, lastAt: now };
}

export const addTime = (run: TrainingRunState, seconds: number, now: number): TrainingRunState => ({
  ...run,
  extra: run.extra + seconds,
  lastAt: now,
});

/** Another exercise in this place, for every round. Once something counted, the training stays as it is. */
export function swapItem(
  run: TrainingRunState,
  exercise: TrainingExercise,
  now: number,
): TrainingRunState {
  const step = currentStep(run);
  if (step?.kind !== "WORK" || !canSwap(run)) return run;
  const items = run.plan.items.map((item, index) =>
    index === step.itemIndex ? newItem(exercise) : item,
  );
  return { ...run, plan: { ...run.plan, items }, extra: 0, clock: startClock(now), lastAt: now };
}

export function canSwap(run: TrainingRunState): boolean {
  const step = currentStep(run);
  return (
    step?.kind === "WORK" &&
    run.count === 0 &&
    !run.results.some(({ itemIndex }) => itemIndex === step.itemIndex)
  );
}

export const toggleClock = (run: TrainingRunState, now: number): TrainingRunState => ({
  ...run,
  clock: run.clock.since === null ? resumeClock(run.clock, now) : pauseClock(run.clock, now),
  lastAt: now,
});

/** Moves past every timer that has ended, each at the moment it ended. */
export function tickRun(run: TrainingRunState, now: number): TrainingRunState {
  let state = run;
  for (;;) {
    const seconds = stepSeconds(state);
    const { before, since } = state.clock;
    if (seconds === null || since === null) return state;
    const end = since + seconds * 1000 - before;
    if (now < end) return state;
    state = leaveStep(state, end, seconds);
  }
}

/** Ends the training here. One left open for over a day ended when it was last used. */
export function finishRun(run: TrainingRunState, now: number): TrainingRunState {
  if (run.endedAt !== null) return run;
  const end = Math.max(run.startedAt, now - run.startedAt > DAY_SECONDS * 1000 ? run.lastAt : now);
  const state = tickRun(run, end);
  if (state.endedAt !== null) return state;
  const { results } = nextStep(state, end);
  return { ...state, results, lastAt: end, endedAt: end };
}
