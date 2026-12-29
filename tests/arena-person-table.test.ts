import assert from "node:assert/strict";
import test from "node:test";
import { createArenaPersonTable } from "../apps/api/src/modules/arena/application/arena-person-table.js";

test("rankings cap the shared score at 20 rows and publish win rate inputs separately", async () => {
  const candidates = Array.from({ length: 23 }, (_, index) => ({
    userId: String(index),
    username: `athlete-${index}`,
    displayName: `Athlete ${index}`,
    photoUrl: null,
    positions: [],
    team: null,
    sports: ["BOXING" as const],
    athleteHref: "passport" as const,
  }));
  const read = createArenaPersonTable(
    { rankingCandidates: async () => candidates },
    async (id) => ({ rating: 70 + Number(id) }),
    { readRecords: async () => [{ userId: "22", wins: 2, losses: 1, played: 4 } as never] },
  );
  const { items } = await read("athletes");
  assert.equal(items.length, 20);
  assert.equal(items[0]?.score, 92);
  assert.deepEqual([items[0]?.wins, items[0]?.losses, items[0]?.played], [2, 1, 4]);
  assert.equal("userId" in items[0]!, false);
});
