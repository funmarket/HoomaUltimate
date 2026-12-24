import assert from "node:assert/strict";
import test from "node:test";
import { trainingSetInputSchema } from "@hooma/contracts/training";
import { JSDOM } from "jsdom";
import {
  LENGTHS,
  LEVELS,
  newThisWeek,
  ROUTINES,
  routinePlan,
  routinesFor,
} from "../packages/frontend/src/training/routines";
import { planSeconds } from "../packages/frontend/src/training/training-plans";
import {
  keepPreferences,
  readPreferences,
} from "../packages/frontend/src/training/training-preferences";

const strongLegs = ROUTINES.find(({ id }) => id === "strong-legs")!;
const stretches = ROUTINES.filter(({ goal }) => goal === "STRETCH");

test("every routine is a valid training at every length and level, near the time it promises", () => {
  assert.equal(ROUTINES.length, 16);
  assert.equal(new Set(ROUTINES.map(({ id }) => id)).size, 16);
  for (const routine of ROUTINES)
    for (const minutes of LENGTHS)
      for (const level of LEVELS) {
        const plan = routinePlan(routine, minutes, level);
        const label = `${routine.id} ${minutes} ${level}`;
        assert.equal(trainingSetInputSchema.safeParse(plan).success, true, label);
        // It cannot be closer than half a round, and no routine is shorter than one.
        const round = planSeconds({ ...plan, rounds: 2 }) - planSeconds({ ...plan, rounds: 1 });
        const off = Math.abs(planSeconds(plan) - minutes * 60);
        assert.ok(off <= round / 2 + 1, `${label}: ${planSeconds(plan)} s`);
      }
});

test("a longer training has more rounds, and a harder one asks more and rests less", () => {
  const rounds = (minutes: 10 | 20) => routinePlan(strongLegs, minutes, "MEDIUM").rounds;
  assert.ok(rounds(20) > rounds(10));
  const [easy, hard] = (["EASY", "HARD"] as const).map((level) =>
    routinePlan(strongLegs, 10, level),
  );
  assert.ok(hard!.items.every((item, index) => item.target! > easy!.items[index]!.target!));
  assert.ok(hard!.restSeconds < easy!.restSeconds);
});

test("stretching never gets harder and has no rest", () => {
  for (const routine of stretches) {
    const plans = LEVELS.map((level) => routinePlan(routine, 10, level));
    assert.deepEqual(plans[0], plans[2]);
    assert.equal(plans[0]!.restSeconds, 0);
  }
});

test("women and men see the same routines, in their own order", () => {
  const [women, men] = (["WOMAN", "MAN"] as const).map((person) => routinesFor("TONE", person));
  assert.equal(women!.length, 4);
  assert.deepEqual([...women!].sort(byId), [...men!].sort(byId));
  assert.equal(women![0]!.first, "WOMEN");
  assert.notEqual(men![0]!.first, "WOMEN");
});
const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

test("two routines of different kinds are new from Monday to Sunday", () => {
  const ids = (date: Date) => newThisWeek(date).map(({ id }) => id);
  const monday = new Date(2026, 11, 21);
  const sunday = new Date(2026, 11, 27, 23, 59);
  assert.deepEqual(ids(monday), ids(sunday));
  for (let week = 0; week < 60; week++) {
    // Also over a new year, and over the change to summer time.
    const now = new Date(2026, 11, 21 + week * 7);
    const [one, other] = newThisWeek(now);
    assert.notEqual(one.goal, other.goal);
    const next = ids(new Date(2026, 11, 28 + week * 7));
    assert.ok(!next.some((id) => ids(now).includes(id)), `week ${week}`);
  }
  const seen = new Set(
    Array.from({ length: 8 }, (_, week) => ids(new Date(2026, 11, 21 + week * 7))).flat(),
  );
  assert.equal(seen.size, 16, "every routine has its week");
});

test("the phone remembers the choices, and broken ones do no harm", () => {
  const { window } = new JSDOM("", { url: "http://localhost/" });
  Object.defineProperty(globalThis, "localStorage", { value: window.localStorage });
  const usual = { person: "WOMAN", goal: "STRONGER", minutes: 10, level: "MEDIUM" } as const;
  assert.deepEqual(readPreferences(), usual);
  const mine = { person: "MAN", goal: "SWEAT", minutes: 20, level: "HARD" } as const;
  keepPreferences(mine);
  assert.deepEqual(readPreferences(), mine);
  window.localStorage.setItem("hooma-training-choices", '{"person":"MAN","minutes":7}');
  assert.deepEqual(readPreferences(), { ...usual, person: "MAN" });
  window.localStorage.setItem("hooma-training-choices", "{");
  assert.deepEqual(readPreferences(), usual);
});
