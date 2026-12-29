import assert from "node:assert/strict";
import test from "node:test";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import { seasonStandingsFromFixtures } from "../apps/api/src/modules/teams/application/team-season-statistics.js";

const team = (id: string) => ({
  id,
  name: id,
  badgeUrl: `/api/public/v1/teams/${id}/identity/badge/content`,
});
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
  const table = seasonStandingsFromFixtures(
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
  assert.deepEqual(team, fixture.home);
  assert.deepEqual([points, played, goalDifference, lastFive], [4, 2, 1, ["D", "W"]]);
});

test("Team page and Arena standings consume the same uncapped official statistics", async () => {
  const { createTeamSeasonStatistics } =
    await import("../apps/api/src/modules/teams/application/team-season-statistics.js");
  const calls: unknown[] = [];
  const read = async (
    _cursor: string | undefined,
    _live: boolean,
    filters: Record<string, unknown>,
  ) => {
    calls.push(filters);
    return {
      items: [
        fixture,
        {
          ...fixture,
          id: "cup",
          kind: "tournament" as const,
          gameId: null,
          score: { home: 3, away: 3 },
        },
      ],
      nextCursor: null,
    };
  };
  const stats = createTeamSeasonStatistics(
    read,
    async () => ({ items: [], nextCursor: null }),
    async () => ["Atlas"],
  );
  const board = await stats.table({ season: 2026, country: "MA" });
  const own = await stats.forTeam("Atlas", { season: 2026 });
  const { rank: _rank, ...shared } = board.items[0]!;
  assert.deepEqual(own, shared);
  assert.equal(own?.played, 2);
  assert.deepEqual(calls, [
    { season: 2026, country: "MA", official: "true" },
    { season: 2026, teamId: "Atlas", official: "true" },
  ]);
});
