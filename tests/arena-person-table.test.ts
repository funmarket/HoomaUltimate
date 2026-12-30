import assert from "node:assert/strict";
import test from "node:test";
import { createArenaPersonTable } from "../apps/api/src/modules/arena/application/arena-person-table.js";

const candidates = Array.from({ length: 1000 }, (_, index) => ({
  userId: String(index),
  username: `athlete-${index}`,
  displayName: `Athlete ${index}`,
  photoUrl: null,
  positions: [],
  team: null,
  sports: ["BOXING" as const],
  athleteHref: "passport" as const,
}));
const reader = {
  rankingCandidates: async (kind: string, after: string | null, limit: number) => {
    const start =
      after === null ? 0 : Number(kind === "athletes" ? after.replace("athlete-", "") : after) + 1;
    return candidates.slice(start, start + limit);
  },
};
test("football ranks use batched canonical Player Card scores and select the global top 20", async () => {
  let calls = 0;
  const read = createArenaPersonTable(
    reader,
    async (ids: readonly string[]) => {
      calls++;
      return new Map(ids.map((id) => [id, { overallRating: Number(id) === 999 ? 100 : 60 }]));
    },
    { readRecords: async () => [] },
  );
  const { items } = await read("players");
  assert.equal(items.length, 20);
  assert.equal(items[0]?.username, "athlete-999");
  assert.equal(items[0]?.score, 100);
  assert.equal(calls, 32);
  assert.equal("userId" in items[0]!, false);
});

test("athlete browsing retains sports and public challenge records without applying football score", async () => {
  const read = createArenaPersonTable(
    reader,
    async () => {
      throw new Error("Football score must not be used for athletes");
    },
    { readRecords: async () => [{ userId: "0", wins: 2, losses: 1, played: 4 } as never] },
  );
  const first = await read("athletes");
  assert.equal(first.items.length, 20);
  assert.equal(first.items[0]?.score, null);
  assert.deepEqual(first.items[0]?.sports, ["BOXING"]);
  assert.deepEqual(
    [first.items[0]?.wins, first.items[0]?.losses, first.items[0]?.played],
    [2, 1, 4],
  );
  assert.equal(first.nextCursor, "athlete-19");
  const next = await read("athletes", first.nextCursor);
  assert.equal(next.items[0]?.username, "athlete-20");
});
