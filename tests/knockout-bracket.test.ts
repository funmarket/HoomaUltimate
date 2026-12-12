import assert from "node:assert/strict";
import test from "node:test";
import {
  advancementSlot,
  bracketRounds,
  buildKnockoutBracket,
  decideWinner,
} from "../apps/api/src/modules/tournaments/domain/knockout-bracket.js";

const ids = (count: number) => Array.from({ length: count }, (_, index) => `e${index + 1}`);
const at = (matches: ReturnType<typeof buildKnockoutBracket>, round: number, position: number) =>
  matches.find((match) => match.round === round && match.position === position);

test("a power-of-two field pairs the top seed with the last and creates every round", () => {
  const matches = buildKnockoutBracket(ids(8));
  assert.equal(matches.length, 7);
  assert.deepEqual(
    [1, 2, 3, 4].map((p) => [at(matches, 1, p)?.homeEntryId, at(matches, 1, p)?.awayEntryId]),
    [
      ["e1", "e8"],
      ["e4", "e5"],
      ["e2", "e7"],
      ["e3", "e6"],
    ],
  );
  assert.equal(matches.filter((m) => m.winnerEntryId).length, 0);
});

test("top seeds receive byes that are already advanced into round two", () => {
  const matches = buildKnockoutBracket(ids(6));
  assert.equal(bracketRounds(6), 3);
  const byes = matches.filter((m) => m.round === 1 && m.winnerEntryId);
  assert.deepEqual(byes.map((m) => m.winnerEntryId).sort(), ["e1", "e2"]);
  assert.equal(at(matches, 2, 1)?.homeEntryId, "e1");
  assert.equal(at(matches, 2, 2)?.homeEntryId, "e2");
  assert.equal(at(matches, 2, 1)?.awayEntryId, null);
});

test("two entries make a single final; fewer than two is rejected", () => {
  const matches = buildKnockoutBracket(ids(2));
  assert.equal(matches.length, 1);
  assert.equal(advancementSlot(1, 1, 1), null);
  assert.throws(() => buildKnockoutBracket(ids(1)), RangeError);
});

test("winners advance to the paired slot of the next round", () => {
  assert.deepEqual(advancementSlot(1, 1, 3), { round: 2, position: 1, side: "home" });
  assert.deepEqual(advancementSlot(1, 2, 3), { round: 2, position: 1, side: "away" });
  assert.deepEqual(advancementSlot(2, 4, 3), { round: 3, position: 2, side: "away" });
});

test("a winner needs a score margin or distinct penalties, and penalties only for a level match", () => {
  assert.equal(decideWinner({ homeScore: 2, awayScore: 1 }), "home");
  assert.equal(decideWinner({ homeScore: 0, awayScore: 3 }), "away");
  assert.equal(decideWinner({ homeScore: 1, awayScore: 1 }), null);
  assert.equal(
    decideWinner({ homeScore: 1, awayScore: 1, homePenalties: 3, awayPenalties: 4 }),
    "away",
  );
  assert.equal(
    decideWinner({ homeScore: 1, awayScore: 1, homePenalties: 4, awayPenalties: 4 }),
    null,
  );
  assert.equal(
    decideWinner({ homeScore: 2, awayScore: 1, homePenalties: 4, awayPenalties: 3 }),
    null,
  );
});
