import assert from "node:assert/strict";
import test from "node:test";
import type { TrainingItem } from "@hooma/contracts/training";
import {
  elapsedMs,
  pauseClock,
  resumeClock,
  startClock,
} from "../packages/frontend/src/training/training-clock";
import {
  addTime,
  count,
  currentStep,
  finishRun,
  nextStep,
  remainingSeconds,
  runSteps,
  startRun,
  stepDone,
  swapItem,
  tickRun,
  toggleClock,
} from "../packages/frontend/src/training/training-run";

const T = 1_800_000_000_000;
const pushUps: TrainingItem = { exercise: "PUSH_UPS", name: null, mode: "REPS", target: 3 };
const plank: TrainingItem = { exercise: "PLANK", name: null, mode: "TIME", target: 40 };
const run: TrainingItem = { exercise: "RUN", name: null, mode: "STOPWATCH", target: null };
const start = (items: TrainingItem[], rounds = 1, restSeconds = 0) =>
  startRun({ name: "Morning", items, rounds, restSeconds }, "key", T);

test("the clock reads real time, whatever the phone did in between", () => {
  const clock = startClock(T);
  assert.equal(elapsedMs(clock, T + 600_000), 600_000);
  const paused = pauseClock(clock, T + 10_000);
  assert.equal(elapsedMs(paused, T + 90_000), 10_000);
  assert.equal(elapsedMs(pauseClock(paused, T + 90_000), T + 95_000), 10_000);
  const resumed = resumeClock(paused, T + 100_000);
  assert.equal(elapsedMs(resumed, T + 105_000), 15_000);
  assert.equal(elapsedMs(resumeClock(resumed, T + 104_000), T + 105_000), 15_000);
  assert.equal(elapsedMs(clock, T - 60_000), 0);
});

test("rest comes between rounds only", () => {
  const kinds = (rounds: number, rest: number) =>
    runSteps(start([pushUps, plank], rounds, rest))
      .map(({ kind }) => kind[0])
      .join("");
  assert.equal(kinds(2, 30), "WWRWW");
  assert.equal(kinds(2, 0), "WWWW");
});

test("taps count, one can be taken off, and the target moves on", () => {
  let state = start([pushUps, plank]);
  state = count(count(state, 1, T), 1, T);
  state = count(state, -1, T);
  assert.equal(state.count, 1);
  assert.equal(count(count(state, -1, T), -1, T).count, 0);
  state = count(count(state, 1, T), 1, T + 9_000);
  assert.equal(currentStep(state)?.itemIndex, 1);
  assert.deepEqual(state.results, [{ itemIndex: 0, round: 0, value: 3 }]);
  assert.equal(remainingSeconds(state, T + 9_000), 40);
});

test("leaving early keeps what was done; done without tapping means all of it", () => {
  const twice = start([pushUps], 2);
  assert.deepEqual(nextStep(twice, T).results, []);
  assert.equal(nextStep(count(twice, 1, T), T).results[0]?.value, 1);
  assert.equal(stepDone(twice, T).results[0]?.value, 3);
  assert.equal(stepDone(count(twice, 1, T), T).results[0]?.value, 1);
  assert.equal(nextStep(start([plank]), T + 25_400).results[0]?.value, 25);
});

test("a timer that ended while the phone was locked hands over at the right moment", () => {
  const state = tickRun(start([plank, pushUps], 2, 30), T + 300_000);
  assert.equal(currentStep(state)?.itemIndex, 1);
  assert.equal(state.results[0]?.value, 40);
  // Two timers in a row: 40 s of the first, then 20 s of the second.
  assert.equal(remainingSeconds(tickRun(start([plank, plank]), T + 60_000), T + 60_000), 20);
});

test("time can be added and a pause stops it", () => {
  let state = addTime(start([plank]), 15, T);
  assert.equal(remainingSeconds(state, T), 55);
  state = toggleClock(state, T + 5_000);
  assert.equal(remainingSeconds(tickRun(state, T + 500_000), T + 500_000), 50);
  state = toggleClock(state, T + 500_000);
  assert.equal(tickRun(state, T + 550_000).results[0]?.value, 55);
});

test("a stopwatch runs until it is stopped", () => {
  const state = tickRun(start([run]), T + 1_800_000);
  assert.equal(currentStep(state)?.kind, "WORK");
  const done = stepDone(state, T + 1_800_000);
  assert.equal(done.results[0]?.value, 1800);
  assert.equal(done.endedAt, T + 1_800_000);
});

test("ending early keeps the exercise in hand, and an abandoned training ends when last used", () => {
  const ended = finishRun(count(start([pushUps, plank]), 1, T + 1_000), T + 5_000);
  assert.deepEqual(ended.results, [{ itemIndex: 0, round: 0, value: 1 }]);
  assert.equal(ended.endedAt, T + 5_000);
  const day = 86_400_000;
  const left = finishRun(count(start([pushUps]), 1, T + 60_000), T + 3 * day);
  assert.equal(left.endedAt, T + 60_000);
  assert.equal(finishRun(start([run]), T - 5_000).endedAt, T);
});

test("an exercise can be swapped until something of it counted", () => {
  const first = start([pushUps, plank], 2);
  const swapped = swapItem(first, "SQUATS", T + 5_000);
  assert.deepEqual(
    swapped.plan.items.map(({ exercise }) => exercise),
    ["SQUATS", "PLANK"],
  );
  assert.equal(elapsedMs(swapped.clock, T + 6_000), 1_000, "the new one starts from nothing");
  const counted = count(swapped, 1, T);
  assert.equal(swapItem(counted, "LUNGES", T), counted);
  const secondRound = stepDone(stepDone(swapped, T), T + 40_000);
  assert.equal(currentStep(secondRound)?.round, 1);
  assert.equal(swapItem(secondRound, "LUNGES", T), secondRound);
});
