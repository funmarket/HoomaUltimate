import assert from "node:assert/strict";
import test from "node:test";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import { tableFromFixtures } from "../apps/api/src/modules/arena/application/arena-team-table.js";

const team = (id: string) => ({ id, name: id, badgeUrl: null });
const fixture = {
  id: "challenge",
  kind: "challenge",
  gameId: "game",
  tournament: null,
  home: team("Atlas"),
  away: team("Lion"),
  format: "FIVE_V_FIVE",
  startsAt: "2026-02-01T00:00:00.000Z",
  status: "COMPLETED",
  score: { home: 2, away: 1 },
  stream: null,
} satisfies PublicTeamFixture;

test("one standings entry per completed official game across both owning feeds", () => {
  const table = tableFromFixtures(
    [
      fixture,
      fixture,
      { ...fixture, id: "manual", gameId: "other", score: null },
      {
        ...fixture,
        id: "cup",
        kind: "tournament",
        gameId: null,
        startsAt: "2026-06-01T00:00:00.000Z",
        score: { home: 3, away: 3 },
      },
    ],
    new Set(["Atlas"]),
  );
  const [{ team, points, played, goalDifference, lastFive }] = table;
  assert.equal(table.length, 1);
  assert.equal(team.id, "Atlas");
  assert.deepEqual([points, played, goalDifference, lastFive], [4, 2, 1, ["D", "W"]]);
});
