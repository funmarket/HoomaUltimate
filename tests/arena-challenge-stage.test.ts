import assert from "node:assert/strict";
import test from "node:test";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import {
  challengeRow,
  challengeStage,
  type ChallengeStage,
} from "../packages/frontend/src/arena/challenges/challenge-stage";

const NOW = Date.parse("2030-01-01T12:00:00.000Z");
const minutes = (value: number) => new Date(NOW + value * 60_000).toISOString();
const report = (submittedByRole: "CHALLENGER" | "CHALLENGED") =>
  ({ submittedByRole, status: "PENDING_CONFIRMATION" }) as never;

function challenge(change: Partial<ArenaChallenge>): ArenaChallenge {
  const one = (username: string) => ({ username, displayName: username, nickname: null });
  return {
    status: "ACCEPTED",
    decidedBy: "ATHLETES",
    viewerRole: "CHALLENGER",
    startsAt: null,
    settle: null,
    viewerStream: null,
    resolution: null,
    winner: null,
    resultProposals: [],
    challenger: one("ana"),
    challenged: one("bo"),
    ...change,
  } as ArenaChallenge;
}

const cases: readonly [ChallengeStage, Partial<ArenaChallenge>][] = [
  ["sent", { status: "PENDING" }],
  ["incoming", { status: "PENDING", viewerRole: "CHALLENGED" }],
  ["accepted", { startsAt: minutes(1) }],
  ["report", { startsAt: minutes(-1) }],
  ["report", { startsAt: null }],
  ["accepted", { decidedBy: "CROWD", startsAt: minutes(31) }],
  ["golive", { decidedBy: "CROWD", startsAt: minutes(30) }],
  ["onair", { decidedBy: "CROWD", viewerStream: "LIVE" }],
  ["closing", { decidedBy: "CROWD", viewerStream: "FINISHED" }],
  ["waiting", { status: "RESULT_PENDING", resultProposals: [report("CHALLENGER")] }],
  ["confirm", { status: "RESULT_PENDING", resultProposals: [report("CHALLENGED")] }],
  ["dispute", { status: "DISPUTED" }],
  [
    "settling",
    { status: "DISPUTED", settle: { startsAt: minutes(60), proposedByRole: "CHALLENGER" } },
  ],
  [
    "settle",
    { status: "DISPUTED", settle: { startsAt: minutes(60), proposedByRole: "CHALLENGED" } },
  ],
  ["over", { status: "COMPLETED" }],
  ["closed", { status: "EXPIRED" }],
];

test("each state of a challenge gives one next step", () => {
  for (const [stage, change] of cases)
    assert.equal(challengeStage(challenge(change), NOW), stage, JSON.stringify(change));
});

test("a row says it waits for you only when it does", () => {
  const mine = (change: Partial<ArenaChallenge>) => challengeRow(challenge(change)).mine;
  assert.equal(mine({ status: "PENDING", viewerRole: "CHALLENGED" }), true);
  assert.equal(mine({ status: "PENDING" }), false);
  assert.equal(mine({ status: "RESULT_PENDING", resultProposals: [report("CHALLENGER")] }), false);
  assert.equal(mine({ status: "DISPUTED" }), true);
  const over = (winner: ArenaChallenge["winner"], resolution: ArenaChallenge["resolution"]) =>
    challengeRow(challenge({ status: "COMPLETED", winner, resolution })).says;
  assert.equal(over("CHALLENGER", "CROWD_VOTE"), "You won");
  assert.equal(over("CHALLENGED", "NO_SHOW"), "bo won");
  assert.equal(over(null, "CROWD_VOTE"), "Tie");
  assert.equal(over(null, "NO_RESULT"), "No result");
});
