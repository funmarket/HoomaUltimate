import assert from "node:assert/strict";
import test from "node:test";
import { FIRST_5K, legAt } from "../packages/frontend/src/training/run-plan";

const minutes = (week: number) =>
  FIRST_5K[week - 1]!.reduce((total, { seconds }) => total + seconds, 0) / 60;
const longestRun = (week: number) =>
  Math.max(...FIRST_5K[week - 1]!.filter(({ kind }) => kind === "RUN").map((l) => l.seconds));

test("nine weeks go from one minute of running to thirty", () => {
  assert.equal(FIRST_5K.length, 9);
  assert.deepEqual(
    FIRST_5K.map((_, i) => longestRun(i + 1)),
    [60, 90, 180, 300, 480, 600, 1_500, 1_680, 1_800],
  );
  assert.equal(minutes(1), 30);
  assert.equal(minutes(9), 40);
});

test("every run starts and ends with at least a five minute walk and alternates", () => {
  for (const legs of FIRST_5K) {
    assert.deepEqual(legs[0], { kind: "WALK", seconds: 300 });
    assert.ok(legs.at(-1)!.kind === "WALK" && legs.at(-1)!.seconds >= 300);
    legs.forEach(({ kind }, i) => assert.equal(kind, i % 2 ? "RUN" : "WALK"));
  }
});

test("the current part is right on every boundary", () => {
  assert.deepEqual(legAt(1, 0), { index: 0, leg: FIRST_5K[0]![0], remainingSeconds: 300 });
  assert.equal(legAt(1, 299_999)!.remainingSeconds, 1);
  assert.deepEqual(legAt(1, 300_000), { index: 1, leg: FIRST_5K[0]![1], remainingSeconds: 60 });
  assert.equal(legAt(1, 360_000)!.index, 2);
  FIRST_5K.forEach((legs, i) => {
    let start = 0;
    legs.forEach((leg, index) => {
      assert.deepEqual(legAt(i + 1, start), { index, leg, remainingSeconds: leg.seconds });
      start += leg.seconds * 1_000;
    });
    assert.equal(legAt(i + 1, start), null);
  });
});

test("after a long time away the run is over, and an unknown week has no parts", () => {
  assert.equal(legAt(1, 6 * 3_600_000), null);
  assert.equal(legAt(0, 0), null);
  assert.equal(legAt(10, 0), null);
});
