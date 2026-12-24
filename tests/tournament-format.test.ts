import { t } from "./helpers/english-teams.js";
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
    [1, 2, 3].map((round) => roundLabel(t, round, 3)),
    ["Quarterfinals", "Semifinals", "Final"],
  );
  assert.equal(roundLabel(t, 1, 4), "Round 1");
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

test("kick-off shows only the viewer's device clock, with no zone name and no second reading", () => {
  // Device zone is Pacific/Auckland (UTC+13 in December), set above.
  // 2026-12-20 08:00 UTC is 9:00 PM the same day in Auckland.
  const evening = formatKickoff("2026-12-20T08:00:00.000Z", "en");
  assert.match(evening, /9:00\s?PM$/);
  assert.doesNotMatch(evening, /·|Auckland|Africa|Tunis/);
  // 2026-12-20 22:00 UTC is 11:00 AM on the 21st in Auckland: the device clock carries the viewer's own date.
  const nextDay = formatKickoff("2026-12-20T22:00:00.000Z", "en");
  assert.match(nextDay, /Mon, Dec 21.*11:00\s?AM$/);
  assert.doesNotMatch(nextDay, /·|Auckland|Africa|Tunis/);
});
