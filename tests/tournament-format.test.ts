import assert from "node:assert/strict";
import test from "node:test";
import { groupRounds, roundLabel } from "../packages/frontend/src/tournaments/tournament-format.js";

test("rounds are named from the final backwards and grouped in order", () => {
  assert.deepEqual(
    [1, 2, 3].map((round) => roundLabel(round, 3)),
    ["Quarter-finals", "Semi-finals", "Final"],
  );
  assert.equal(roundLabel(1, 4), "Round 1");
  const match = (round: number, position: number) => ({ round, position }) as never;
  const grouped = groupRounds([match(2, 1), match(1, 2), match(1, 1)]);
  assert.deepEqual(
    grouped.map(([round, matches]) => [round, matches.length]),
    [
      [1, 2],
      [2, 1],
    ],
  );
});
