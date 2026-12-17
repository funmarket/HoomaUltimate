import assert from "node:assert/strict";
import test from "node:test";
import { readViewerMatchStats } from "../apps/api/src/modules/officiating/application/player-match-records.js";
import type {
  RefereeBoardStore,
  EventRow,
} from "../apps/api/src/modules/officiating/application/referee-board.store.js";

const entries = { home: "home-entry", away: "away-entry" };
const event = (
  id: string,
  kind: EventRow["kind"],
  revision: number,
  patch: Partial<EventRow> = {},
): EventRow => ({
  id,
  kind,
  revision,
  side: "HOME",
  playerUserId: "private-user",
  incomingUserId: "private-substitute",
  commandKey: "private-command",
  foulEventId: null,
  cardKind: null,
  periodNumber: 1,
  clockSeconds: revision * 60,
  recordedAt: new Date(0),
  ...patch,
});

const store = (events: EventRow[], status: "SUBMITTED" | "CONFIRMED" | null, kickedOff = true) =>
  ({
    readBoard: async () => ({
      board: {
        kickedOffAt: kickedOff ? new Date(0) : null,
        phase: "FULL_TIME",
        reviewDeadlineAt: new Date(Date.now() + 60_000),
      },
      open: { status: "ACTIVE", officialUserId: "private-referee" },
      events,
      lineup: [],
      report: status ? { status } : null,
    }),
  }) as unknown as Pick<RefereeBoardStore, "readBoard">;

test("viewer match events include effective team events without individual attribution or evidence", async () => {
  const events = [
    event("goal", "GOAL", 1),
    event("foul", "FOUL", 2, { side: "AWAY" }),
    event("card", "CARD", 3, { cardKind: "YELLOW" }),
    event("sub", "SUB", 4),
    event("void", "GOAL", 5, { correctsEventId: "goal", voidGoal: true }),
    event("real-goal", "GOAL", 6),
    event("correction", "GOAL", 7, {
      correctsEventId: "real-goal",
      assistUserId: "private-assist",
    }),
  ];
  const provisional = await readViewerMatchStats(store(events, "SUBMITTED"), "match", entries);
  assert.ok(provisional);
  assert.equal(provisional.live, true);
  assert.equal(provisional.home?.goals, 1);
  assert.equal(provisional.away?.fouls, 1);
  assert.equal(provisional.home?.yellowCards, 1);
  assert.equal(provisional.home?.substitutions, 1);
  assert.deepEqual(
    provisional.events?.map(({ id }) => id),
    ["real-goal", "sub", "card", "foul"],
  );
  assert.deepEqual(provisional.events?.[0], {
    id: "real-goal",
    kind: "GOAL",
    side: "HOME",
    cardKind: null,
    clockSeconds: 360,
    periodNumber: 1,
  });
  assert.ok(!JSON.stringify(provisional).includes("private-"));
  const official = await readViewerMatchStats(store(events, "CONFIRMED"), "match", entries);
  assert.equal(official?.live, false);
  assert.deepEqual(official?.events, provisional.events);
});

test("untracked fixture is not represented by a fabricated empty timeline", async () => {
  assert.equal(await readViewerMatchStats(store([], null, false), "match", entries), null);
  const tracked = await readViewerMatchStats(store([], "SUBMITTED"), "match", entries);
  assert.deepEqual(tracked?.events, []);
});
