import assert from "node:assert/strict";
import test from "node:test";
import { teamTotals } from "../packages/frontend/src/tournaments/team-totals.js";

const facts = {
  tournamentId: "t",
  tournamentMatchId: "m",
  tracked: true,
  players: [
    {
      userId: "a",
      teamEntryId: "home",
      appearance: true,
      goals: 2,
      yellowCards: 1,
      redCards: 0,
      fouls: 3,
    },
    {
      userId: "b",
      teamEntryId: "home",
      appearance: true,
      goals: 0,
      yellowCards: 0,
      redCards: 0,
      fouls: 0,
    },
    {
      userId: "c",
      teamEntryId: "away",
      appearance: true,
      goals: 1,
      yellowCards: 0,
      redCards: 1,
      fouls: 2,
    },
  ],
};

test("a side's totals sum only its own confirmed rows; a confirmed zero counts as zero", () => {
  assert.deepEqual(teamTotals(facts, "home"), {
    appearances: 2,
    goals: 2,
    assists: 0,
    yellowCards: 1,
    redCards: 0,
    fouls: 3,
  });
  assert.deepEqual(teamTotals(facts, "away"), {
    appearances: 1,
    goals: 1,
    assists: 0,
    yellowCards: 0,
    redCards: 1,
    fouls: 2,
  });
});

test("a player without a row contributes nothing, and an unknown or null side is empty", () => {
  assert.equal(teamTotals(facts, "elsewhere").appearances, 0);
  assert.equal(teamTotals(facts, null).goals, 0);
});

test("a row that did not feature (appearance false) is not counted as an appearance", () => {
  const withBench = {
    ...facts,
    players: [
      ...facts.players,
      {
        userId: "d",
        teamEntryId: "home",
        appearance: false,
        goals: 0,
        yellowCards: 0,
        redCards: 0,
        fouls: 0,
      },
    ],
  };
  assert.equal(teamTotals(withBench, "home").appearances, 2);
});
