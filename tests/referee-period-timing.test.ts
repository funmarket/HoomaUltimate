import assert from "node:assert/strict";
import test from "node:test";
import {
  loggedStoppageSeconds,
  refereeClockLabel,
} from "../packages/frontend/src/officiating/referee-period-timing.js";

test("football clock shows actual period overrun without counting the first-half overrun twice", () => {
  const rules = { revision: 4, periodSeconds: 2700 };
  const secondHalf = {
    rules,
    phase: "SECOND_HALF" as const,
    clockSeconds: 2800,
    periodElapsedSeconds: 0,
    clockRunning: true,
  };
  assert.equal(refereeClockLabel(secondHalf, 0), "45:00");
  assert.equal(refereeClockLabel({ ...secondHalf, periodElapsedSeconds: 2830 }, 4), "90+2:14");
  assert.equal(
    refereeClockLabel({ ...secondHalf, periodElapsedSeconds: 2834, clockRunning: false }, 60),
    "90+2:14",
  );
  assert.equal(
    refereeClockLabel(
      { ...secondHalf, phase: "HALF_TIME", clockRunning: false, periodElapsedSeconds: 2735 },
      120,
    ),
    "45+0:35",
  );
  assert.equal(
    refereeClockLabel(
      {
        ...secondHalf,
        phase: "FIRST_HALF",
        periodElapsedSeconds: 1509,
        rules: { revision: 5, periodSeconds: 1500 },
      },
      0,
    ),
    "25+0:09",
  );
  const legacy = { rules, phase: secondHalf.phase, clockSeconds: 2800, clockRunning: true };
  assert.equal(refereeClockLabel(legacy, 0), "46:40");
});
test("logged stoppage is the current period's measured tally, not the announced minimum", () => {
  const stoppageTotals = {
    firstHalfSeconds: 38,
    secondHalfSeconds: 87,
    extraTimeSecondHalfSeconds: 25,
  };
  assert.equal(loggedStoppageSeconds({ periodNumber: 1, stoppageTotals }), 38);
  assert.equal(loggedStoppageSeconds({ periodNumber: 2, stoppageTotals }), 87);
  assert.equal(loggedStoppageSeconds({ periodNumber: 3, stoppageTotals }), 0);
  assert.equal(loggedStoppageSeconds({ periodNumber: 4, stoppageTotals }), 25);
});
