import assert from "node:assert/strict";
import test from "node:test";
import type { EventRow } from "../apps/api/src/modules/officiating/application/referee-board.store.js";
import { resolveKnockoutAdvancement } from "../apps/api/src/modules/officiating/domain/knockout-advancement.js";

let nextId = 0;

function event(
  kind: EventRow["kind"],
  side: EventRow["side"],
  cardKind: EventRow["cardKind"] = null,
  playerUserId: string | null = null,
): EventRow {
  const revision = ++nextId;
  return {
    id: `event-${revision}`,
    commandKey: `command-${revision}-unique`,
    kind,
    side,
    playerUserId,
    incomingUserId: null,
    ownGoal: false,
    cardKind,
    foulEventId: null,
    periodNumber: 2,
    clockSeconds: 5000,
    revision,
    recordedAt: new Date(),
  };
}

test("knockout fallback compares red cards before yellow cards and fouls", () => {
  const events = [
    event("CARD", "HOME", "RED", "home-player"),
    event("CARD", "AWAY", "YELLOW", "away-player"),
    event("FOUL", "AWAY"),
    event("FOUL", "AWAY"),
  ];
  const decision = resolveKnockoutAdvancement(events, 1);
  assert.equal(decision.winnerSide, "AWAY");
  assert.equal(decision.method, "ADVANCEMENT_BETTER_STATS");
  assert.deepEqual(decision.evidence, {
    homeGoals: 0,
    awayGoals: 0,
    homeRedCards: 1,
    awayRedCards: 0,
    homeYellowCards: 0,
    awayYellowCards: 1,
    homeFouls: 0,
    awayFouls: 2,
  });
});

test("genuine goals are compared before disciplinary statistics", () => {
  const decision = resolveKnockoutAdvancement(
    [
      event("GOAL", "HOME"),
      event("GOAL", "HOME"),
      event("GOAL", "AWAY"),
      event("CARD", "HOME", "RED", "home-player"),
    ],
    1,
  );
  assert.equal(decision.winnerSide, "HOME");
  assert.equal(decision.method, "ADVANCEMENT_BETTER_STATS");
});

test("equal statistics use the persisted coin outcome without changing the recorded score", () => {
  const events = [event("GOAL", "HOME"), event("GOAL", "AWAY")];
  const decision = resolveKnockoutAdvancement(events, 0);
  assert.equal(decision.winnerSide, "HOME");
  assert.equal(decision.method, "ADVANCEMENT_COIN_TOSS");
  assert.equal(decision.evidence.homeGoals, 1);
  assert.equal(decision.evidence.awayGoals, 1);
});

test("second cautions count as a red card for knockout fallback", () => {
  const events = [
    event("CARD", "HOME", "YELLOW", "home-player"),
    event("CARD", "HOME", "YELLOW", "home-player"),
    event("CARD", "AWAY", "YELLOW", "away-player"),
  ];
  const decision = resolveKnockoutAdvancement(events, 1);
  assert.equal(decision.winnerSide, "AWAY");
  assert.equal(decision.evidence.homeRedCards, 1);
  assert.equal(decision.evidence.awayRedCards, 0);
});

test("yellow cards decide before fouls when red cards are level", () => {
  const decision = resolveKnockoutAdvancement(
    [event("CARD", "HOME", "YELLOW", "home-player"), event("FOUL", "HOME"), event("FOUL", "HOME")],
    1,
  );
  assert.equal(decision.winnerSide, "AWAY");
  assert.equal(decision.method, "ADVANCEMENT_BETTER_STATS");
});

test("fouls decide only after goals, red cards, and yellow cards are level", () => {
  const decision = resolveKnockoutAdvancement([event("FOUL", "AWAY"), event("FOUL", "AWAY")], 1);
  assert.equal(decision.winnerSide, "HOME");
  assert.equal(decision.method, "ADVANCEMENT_BETTER_STATS");
});
