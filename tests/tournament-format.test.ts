import assert from "node:assert/strict";
import test from "node:test";
process.env.TZ = "Pacific/Auckland";

import {
  formatKickoff,
  groupRounds,
  roundLabel,
} from "../packages/frontend/src/tournaments/tournament-format.js";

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

test("kick-off shows the viewer's clock and names the event zone, with its date when the day differs", () => {
  // 2026-12-20 09:00 in Tunis (UTC+1) is 21:00 the same day in Auckland (UTC+13).
  const sameDay = formatKickoff("2026-12-20T08:00:00.000Z", "Africa/Tunis");
  assert.match(sameDay, /9:00\s?AM Africa\/Tunis$/);
  // 2026-12-20 23:00 in Tunis is already the 21st in Auckland: the event reading carries its own date.
  const nextDay = formatKickoff("2026-12-20T22:00:00.000Z", "Africa/Tunis");
  assert.match(nextDay, /Mon, Dec 21.* · Sun, Dec 20.*11:00\s?PM Africa\/Tunis$/);
  assert.equal(formatKickoff("2026-12-20T08:00:00.000Z", "Pacific/Auckland").includes("·"), false);
});
