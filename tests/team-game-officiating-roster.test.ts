import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@hooma/database";
import { readOfficiatingLineups } from "../apps/api/src/modules/teams/infrastructure/team-game-officiating-roster.js";

const game = {
  id: "game",
  format: "FIVE_V_FIVE" as const,
  homeTeamId: "home",
  awayTeamId: "away",
};
const selectedAt = new Date("2026-12-16T10:00:00Z");

function registered(index: number) {
  const userId = `user-${index}`;
  return {
    gameId: game.id,
    teamId: game.homeTeamId,
    side: "HOME",
    userId,
    removedAt: null,
    selectedAt,
    source: "TEAM_PLAYER",
    teamPlayer: { active: true, leftAt: null, teamId: game.homeTeamId, userId },
  };
}

function read(rows: unknown[], bench: unknown[] = []) {
  const tx = {
    teamGameFormation: {
      findMany: async () => [
        {
          id: "formation",
          side: "HOME",
          teamId: game.homeTeamId,
          matchFormat: game.format,
          updatedAt: selectedAt,
          slots: rows.map((participant) => ({ participant })),
          bench: bench.map((participant) => ({ participant })),
        },
      ],
    },
  } as unknown as Prisma.TransactionClient;
  return readOfficiatingLineups(tx, game);
}

const starters = () => Array.from({ length: 5 }, (_, index) => registered(index));

test("Challenge freeze preserves the registered lineup and accepted HOOMA guest bench", async () => {
  const guest = { ...registered(5), source: "GUEST", teamPlayer: null };
  const result = await read(starters(), [guest]);
  assert.equal(result.HOME?.players.length, 6);
  assert.deepEqual(result.HOME?.players[5], {
    userId: guest.userId,
    side: "HOME",
    role: "BENCH",
  });
});

test("Challenge freeze ignores external and unknown rows without losing eligible starters", async () => {
  for (const source of ["EXTERNAL", "UNKNOWN"]) {
    const external = { ...registered(5), source };
    assert.equal((await read([...starters().slice(0, 4), external])).HOME?.players.length, 4);
    assert.deepEqual(
      (await read(starters(), [external])).HOME?.players,
      (await read(starters())).HOME?.players,
    );
  }
});

test("Challenge freeze excludes accountless guests and mismatched memberships without dropping eligible players", async () => {
  for (const invalid of [
    { ...registered(5), source: "GUEST", userId: null, teamPlayer: null },
    { ...registered(5), teamPlayer: { ...registered(5).teamPlayer, teamId: "away" } },
    { ...registered(5), teamPlayer: { ...registered(5).teamPlayer, userId: "other-user" } },
  ]) {
    assert.deepEqual(
      (await read(starters(), [invalid])).HOME?.players,
      (await read(starters())).HOME?.players,
    );
  }
});
