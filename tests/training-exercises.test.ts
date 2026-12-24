import assert from "node:assert/strict";
import test from "node:test";
import { trainingExerciseSchema, trainingItemSchema } from "@hooma/contracts/training";
import {
  EXERCISES,
  nextSwap,
  swapsFor,
  type BuiltInExercise,
} from "../packages/frontend/src/training/exercises";
import { itemName, newItem } from "../packages/frontend/src/training/training-plans";

const names = Object.keys(EXERCISES) as BuiltInExercise[];

test("forty exercises each have a name, a short tip and an amount HOOMA accepts", () => {
  assert.equal(names.length, 40);
  assert.deepEqual([...names, "CUSTOM"].sort(), [...trainingExerciseSchema.options].sort());
  assert.equal(new Set(names.map((name) => EXERCISES[name].name)).size, names.length);
  for (const name of names) {
    const { tip } = EXERCISES[name];
    assert.ok(tip.length > 0 && tip.length <= 70, `${name}: ${tip}`);
    assert.equal(trainingItemSchema.safeParse(newItem(name)).success, true, name);
  }
});

test("a swap works the same muscles and is not already in the training", () => {
  const swaps = swapsFor("SQUATS", ["SQUATS", "LUNGES"]);
  assert.ok(swaps.length > 0);
  assert.ok(swaps.every((name) => EXERCISES[name].muscle === "LEGS"));
  assert.ok(!swaps.includes("SQUATS") && !swaps.includes("LUNGES"));
});

test("swapping again and again offers every other one before it repeats", () => {
  const seen = new Set<string>();
  let current: BuiltInExercise = "SQUATS";
  for (let turn = 0; turn < 6; turn++) {
    seen.add(current);
    current = nextSwap(current, [current])!;
  }
  assert.equal(current, "SQUATS");
  assert.equal(seen.size, names.filter((name) => EXERCISES[name].muscle === "LEGS").length);
  assert.equal(nextSwap("CUSTOM", []), null);
});

test("an exercise from a newer HOOMA still has a readable name", () => {
  assert.equal(itemName({ exercise: "FUTURE_MOVE" as never, name: null }), "Exercise");
});
