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
