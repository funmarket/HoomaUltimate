import assert from "node:assert/strict";
import test from "node:test";
import { officialFacts } from "../apps/api/src/modules/officiating/domain/official-facts.js";

const lineup = [
  { userId: "starter", entryId: "home", role: "STARTER" as const },
  { userId: "bench", entryId: "home", role: "BENCH" as const },
  { userId: "idle", entryId: "away", role: "BENCH" as const },
];

test("official facts: starters appear, bench players only when brought on, cards and goals counted by player", () => {
  const facts = officialFacts({
    lineup,
    refereeUserId: "referee",
    events: [
      { kind: "GOAL", playerUserId: "starter", incomingUserId: null, cardKind: null },
      { kind: "SUB", playerUserId: "starter", incomingUserId: "bench", cardKind: null },
      { kind: "FOUL", playerUserId: "bench", incomingUserId: null, cardKind: null },
      { kind: "CARD", playerUserId: "bench", incomingUserId: null, cardKind: "YELLOW" },
      { kind: "CARD", playerUserId: "bench", incomingUserId: null, cardKind: "RED" },
    ],
  });
  const byUser = new Map(facts.map((fact) => [fact.userId, fact]));

  assert.deepEqual(byUser.get("starter"), {
    userId: "starter",
    role: "PLAYER",
    teamEntryId: "home",
    appearance: true,
    goals: 1,
    yellowCards: 0,
    redCards: 0,
    fouls: 0,
  });
  // Brought on by a substitution, so the bench player appears and carries the discipline recorded against them.
  assert.equal(byUser.get("bench")?.appearance, true);
  assert.equal(byUser.get("bench")?.yellowCards, 1);
  assert.equal(byUser.get("bench")?.redCards, 1);
  // Fouls are attributed by the player named on the event: one foul for this player, a confirmed count.
  assert.equal(byUser.get("bench")?.fouls, 1);
  // Never on the pitch: no appearance, and no facts beyond the zero line.
  assert.equal(byUser.get("idle")?.appearance, false);
  assert.equal(byUser.get("idle")?.goals, 0);
  // A player with no fouls in the confirmed log holds a confirmed zero, not an absent statistic.
  assert.equal(byUser.get("idle")?.fouls, 0);
});

test("official facts: a foul with no attributed player credits nobody", () => {
  const facts = officialFacts({
    lineup,
    refereeUserId: "referee",
    events: [{ kind: "FOUL", playerUserId: null, incomingUserId: null, cardKind: null }],
  });
  assert.ok(facts.every((fact) => fact.fouls === 0));
});

test("official facts: the referee has one refereeing fact with no player appearance or discipline", () => {
  const facts = officialFacts({ lineup: [], events: [], refereeUserId: "referee" });
  assert.deepEqual(facts, [
    {
      userId: "referee",
      role: "REFEREE",
      teamEntryId: null,
      appearance: false,
      goals: 0,
      yellowCards: 0,
      redCards: 0,
      fouls: 0,
    },
  ]);
});

test("viewer team totals count effective unattributed events and substitutions without player records", async () => {
  const { readViewerMatchStats } =
    await import("../apps/api/src/modules/officiating/application/player-match-records.js");
  const { EMPTY_CLOCK } = await import("../apps/api/src/modules/officiating/domain/match-clock.js");
  const { kickoff } = await import("../apps/api/src/modules/officiating/domain/match-clock.js");
  const now = new Date();
  const gameClock = kickoff(EMPTY_CLOCK, now, true);
  const event = (
    id: string,
    kind: "GOAL" | "FOUL" | "CARD" | "SUB",
    side: "HOME" | "AWAY",
    playerUserId: string | null = null,
    incomingUserId: string | null = null,
    cardKind: "YELLOW" | "RED" | null = null,
  ) => ({
    id,
    commandKey: id,
    kind,
    side,
    playerUserId,
    incomingUserId,
    cardKind,
    foulEventId: null,
    periodNumber: 1,
    clockSeconds: 10,
    revision: 1,
    recordedAt: now,
  });
  const snapshot = {
    board: {
      ...gameClock,
      id: "board",
      enabled: true,
      extraTimePeriodStartSeconds: null,
      lastShootoutActivityAt: null,
      shootoutInterruptedAt: null,
      extraTimeStartedAt: null,
      extraTimeHalfTimeEndsAt: null,
      goldenGoalEventId: null,
      goldenGoalRemainingMs: null,
      operationalDeadlineAt: new Date(now.getTime() + 180 * 60_000),
      pausedAt: null,
      remainingOperationalMs: null,
      timedOutAt: null,
      reviewDeadlineAt: null,
      knockoutDecisionDeadlineAt: null,
    },
    open: {
      id: "assignment",
      officialUserId: "referee",
      appointedByUserId: "organizer",
      status: "ACTIVE" as const,
    },
    lineup,
    events: [
      event("first", "GOAL", "HOME"),
      event("voided", "GOAL", "AWAY"),
      { ...event("correction", "GOAL", "AWAY"), correctsEventId: "voided", voidGoal: true },
      event("foul", "FOUL", "HOME"),
      event("yellow", "CARD", "HOME", null, null, "YELLOW"),
      event("sub", "SUB", "HOME", "starter", "bench"),
    ],
    report: null,
    reportActions: [],
    stoppageHistory: [],
    deviceRecording: null,
  };
  const stats = await readViewerMatchStats({ readBoard: async () => snapshot }, "match", {
    home: "home",
    away: "away",
  });
  assert.equal(stats?.home?.goals, 1);
  assert.equal(stats?.away?.goals, 0);
  assert.equal(stats?.home?.fouls, 1);
  assert.equal(stats?.home?.yellowCards, 1);
  assert.equal(stats?.home?.substitutions, 1);
  assert.equal(stats?.home?.appearances, 2);
  assert.equal("players" in (stats ?? {}), false);
  assert.equal(JSON.stringify(stats).includes("userId"), false);
});
