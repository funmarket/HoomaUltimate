import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveShootout,
  type KickOutcome,
  type KickSide,
  type ShootoutRecord,
} from "../apps/api/src/modules/officiating/domain/penalty-shootout.js";

const home = ["h1", "h2", "h3"];
const away = ["a1", "a2", "a3"];
const setup = { firstSide: "HOME", initialKicks: 5, players: { HOME: home, AWAY: away } } as const;
function kick(id: string, side: KickSide, playerId: string, outcome: KickOutcome): ShootoutRecord {
  return { id, kind: "KICK", side, playerId, outcome };
}

test("a five-kick series ends when the other team cannot recover", () => {
  const records = home.flatMap((player, index) => [
    kick(`h-${index}`, "HOME", player, "SCORED"),
    kick(`a-${index}`, "AWAY", away[index]!, "SAVED"),
  ]);
  const state = deriveShootout(setup, records);
  assert.deepEqual(state.goals, { HOME: 3, AWAY: 0 });
  assert.equal(state.winningSide, "HOME");
  assert.equal(state.nextSide, null);
  assert.throws(
    () => deriveShootout(setup, [...records, kick("late", "HOME", "h1", "SCORED")]),
    /already has a winner/,
  );
});

test("a three-kick series with away first resolves sudden death only after an equal pair", () => {
  const rules = { ...setup, firstSide: "AWAY", initialKicks: 3 } as const;
  const records = away.flatMap((player, index) => [
    kick(`a-${index}`, "AWAY", player, "SCORED"),
    kick(`h-${index}`, "HOME", home[index]!, "SCORED"),
  ]);
  records.push(kick("a-4", "AWAY", "a3", "SCORED"));
  const incompletePair = deriveShootout(rules, records);
  assert.equal(incompletePair.winningSide, null);
  assert.equal(incompletePair.kicks.at(-1)?.suddenDeath, true);
  records.push(kick("h-4", "HOME", "h2", "MISSED"));
  assert.equal(deriveShootout(rules, records).winningSide, "AWAY");
  const corrected: ShootoutRecord[] = [
    ...records,
    { id: "fix", kind: "CORRECT_KICK", correctsId: "h-4", outcome: "SCORED" },
  ];
  assert.equal(deriveShootout(rules, corrected).winningSide, null);
  assert.equal(deriveShootout(rules, corrected).kicks.at(-1)?.outcome, "SCORED");
  const originalKick = records.at(-1);
  assert.equal(originalKick?.kind === "KICK" && originalKick.outcome, "MISSED");
  const voided: ShootoutRecord[] = [
    ...corrected,
    { id: "void", kind: "CORRECT_KICK", correctsId: "h-4", outcome: "VOID" },
  ];
  assert.equal(deriveShootout(rules, voided).nextSide, "HOME");
  assert.throws(
    () =>
      deriveShootout(rules, [
        ...records,
        { id: "old", kind: "CORRECT_KICK", correctsId: "a-4", outcome: "VOID" },
      ]),
    /other side/,
  );
});

test("shootout discipline requires re-equalization and stays separate from match cards", () => {
  const unequal = { ...setup, players: { HOME: [...home, "h4"], AWAY: away } };
  const start = kick("first", "HOME", "h1", "SCORED");
  assert.throws(() => deriveShootout(unequal, [start]), /Equalize/);
  const records: ShootoutRecord[] = [
    { id: "exclude", kind: "EXCLUDE", side: "HOME", playerId: "h4" },
    start,
  ];
  assert.throws(
    () => deriveShootout(unequal, [...records, kick("wrong", "HOME", "h2", "SCORED")]),
    /other side/,
  );
  const awayKick = kick("a-1", "AWAY", "a1", "MISSED");
  records.push(awayKick);
  assert.throws(
    () => deriveShootout(unequal, [...records, kick("repeat", "HOME", "h1", "MISSED")]),
    /before a repeat/,
  );
  records.push({ id: "first-caution", kind: "CARD", side: "HOME", playerId: "h2", card: "YELLOW" });
  assert.ok(deriveShootout(unequal, records).eligible.HOME.includes("h2"));
  records.push({
    id: "second-caution",
    kind: "CARD",
    side: "HOME",
    playerId: "h2",
    card: "YELLOW",
  });
  assert.deepEqual(deriveShootout(unequal, records).nextKickers, []);
  records.push({ id: "equalize", kind: "EXCLUDE", side: "AWAY", playerId: "a3" });
  assert.deepEqual(deriveShootout(unequal, records).nextKickers, ["h3"]);
});

test("a goalkeeper replacement by an equalization exclusion preserves rotation", () => {
  const unequal = { ...setup, players: { HOME: [...home, "h4"], AWAY: away } };
  const records: ShootoutRecord[] = [
    { id: "exclude", kind: "EXCLUDE", side: "HOME", playerId: "h4" },
    { id: "keeper", kind: "KEEPER", side: "HOME", playerId: "h1" },
    kick("h-1", "HOME", "h1", "SCORED"),
    kick("a-1", "AWAY", "a1", "SAVED"),
    { id: "replacement", kind: "REPLACE_KEEPER", side: "HOME", playerId: "h4" },
  ];
  const state = deriveShootout(unequal, records);
  assert.deepEqual(state.nextKickers, ["h2", "h3"]);
  assert.equal(state.kicks[0]?.playerId, "h1");
  assert.throws(
    () => deriveShootout(unequal, [...records, kick("outgoing", "HOME", "h1", "SCORED")]),
    /not eligible/,
  );
});

test("earlier corrections revalidate the retained sequence and require explicit later voids", () => {
  const rules = { ...setup, initialKicks: 3 } as const;
  const records = [
    kick("home-first", "HOME", "h1", "MISSED"),
    kick("away-first", "AWAY", "a1", "MISSED"),
    kick("home-second", "HOME", "h2", "SCORED"),
    kick("away-second", "AWAY", "a2", "MISSED"),
    kick("home-third", "HOME", "h3", "SCORED"),
  ];
  const correction = {
    id: "correct-early",
    kind: "CORRECT_KICK",
    correctsId: "home-first",
    outcome: "SCORED",
  } as const;
  assert.throws(() => deriveShootout(rules, [...records, correction]), /already has a winner/);
  assert.throws(
    () =>
      deriveShootout(rules, [
        ...records,
        { ...correction, voidFollowingIds: ["away-second", "home-third"] },
      ]),
    /all following kicks/,
  );
  const reconciled = deriveShootout(rules, [
    ...records,
    { ...correction, voidFollowingIds: ["away-first", "home-second", "away-second", "home-third"] },
  ]);
  assert.deepEqual(
    reconciled.kicks.map((entry) => entry.id),
    ["home-first"],
  );
  assert.equal(reconciled.nextSide, "AWAY");
  assert.equal(reconciled.goals.HOME, 1);
  assert.equal(records.length, 5);
});

test("a named goalkeeper substitute consumes only a known remaining entitlement", () => {
  const rules = { ...setup, namedSubstitutes: { HOME: ["reserve"], AWAY: [] } };
  const records: ShootoutRecord[] = [
    { id: "initial-keeper", kind: "KEEPER", side: "HOME", playerId: "h1" },
    { id: "replacement", kind: "REPLACE_KEEPER", side: "HOME", playerId: "reserve" },
  ];
  assert.throws(() => deriveShootout(rules, records), /entitled named substitute/);
  assert.throws(
    () => deriveShootout({ ...rules, substitutionRemaining: { HOME: 0, AWAY: 0 } }, records),
    /entitled named substitute/,
  );
  const allowed = deriveShootout(
    { ...rules, substitutionRemaining: { HOME: 1, AWAY: 0 } },
    records,
  );
  assert.equal(allowed.keepers.HOME, "reserve");
  assert.deepEqual(allowed.replacements.HOME, []);
  assert.ok(!allowed.eligible.HOME.includes("h1"));
});
