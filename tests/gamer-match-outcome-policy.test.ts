import assert from "node:assert/strict";
import test from "node:test";
import {
  decideGamerMatchOutcome,
  gamerMatchWinnerSide,
} from "../packages/domain/src/gamers/match-outcome.policy.ts";

const past = new Date("2026-01-01T10:00:00Z");
const beforeDeadline = new Date("2026-01-01T09:59:00Z");
const afterDeadline = new Date("2026-01-01T10:01:00Z");

const challenger = (challengerScore: number, challengedScore: number) => ({
  side: "CHALLENGER" as const,
  challengerScore,
  challengedScore,
});
const challenged = (challengerScore: number, challengedScore: number) => ({
  side: "CHALLENGED" as const,
  challengerScore,
  challengedScore,
});

test("aligned submissions verify on the matched scores", () => {
  const decision = decideGamerMatchOutcome({
    submissions: [challenger(3, 1), challenged(3, 1)],
    submissionDeadline: past,
    now: afterDeadline,
  });
  assert.deepEqual(decision, {
    kind: "VERIFY",
    challengerScore: 3,
    challengedScore: 1,
    winnerSide: "CHALLENGER",
    resolution: "MATCHED_SUBMISSIONS",
  });
});

test("conflicting submissions dispute the match", () => {
  const decision = decideGamerMatchOutcome({
    submissions: [challenger(3, 1), challenged(0, 2)],
    submissionDeadline: past,
    now: afterDeadline,
  });
  assert.deepEqual(decision, { kind: "DISPUTE" });
});

test("two submissions from one side leave the other side missing and wait", () => {
  const decision = decideGamerMatchOutcome({
    submissions: [challenger(3, 1), challenger(3, 1)],
    submissionDeadline: past,
    now: afterDeadline,
  });
  assert.deepEqual(decision, { kind: "WAIT" });
});

test("a single submission waits before the deadline and verifies after it", () => {
  const single = [challenger(2, 0)];
  assert.deepEqual(
    decideGamerMatchOutcome({ submissions: single, submissionDeadline: past, now: beforeDeadline }),
    { kind: "WAIT" },
  );
  assert.deepEqual(
    decideGamerMatchOutcome({ submissions: single, submissionDeadline: past, now: afterDeadline }),
    {
      kind: "VERIFY",
      challengerScore: 2,
      challengedScore: 0,
      winnerSide: "CHALLENGER",
      resolution: "SINGLE_SUBMISSION_TIMEOUT",
    },
  );
});

test("a single submission with no deadline keeps waiting", () => {
  assert.deepEqual(
    decideGamerMatchOutcome({
      submissions: [challenged(0, 2)],
      submissionDeadline: null,
      now: afterDeadline,
    }),
    { kind: "WAIT" },
  );
});

test("a single timeout submission that is tied has no winner", () => {
  const decision = decideGamerMatchOutcome({
    submissions: [challenged(1, 1)],
    submissionDeadline: past,
    now: afterDeadline,
  });
  assert.deepEqual(decision, {
    kind: "VERIFY",
    challengerScore: 1,
    challengedScore: 1,
    winnerSide: null,
    resolution: "SINGLE_SUBMISSION_TIMEOUT",
  });
});

test("gamerMatchWinnerSide resolves a tie to null", () => {
  assert.equal(gamerMatchWinnerSide(2, 2), null);
  assert.equal(gamerMatchWinnerSide(0, 1), "CHALLENGED");
  assert.equal(gamerMatchWinnerSide(4, 1), "CHALLENGER");
});
