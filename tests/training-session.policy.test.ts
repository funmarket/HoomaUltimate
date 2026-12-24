import assert from "node:assert/strict";
import test from "node:test";
import {
  trainingItemSchema,
  trainingSessionCreateSchema,
  trainingSetInputSchema,
} from "@hooma/contracts/training";
import { checkTrainingSession } from "@hooma/domain/training";

const pushUps = { exercise: "PUSH_UPS", name: null, mode: "REPS", target: 15 } as const;
const now = new Date("2026-12-24T18:00:00.000Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();

const session = (over: object = {}) => ({
  idempotencyKey: "7f1f3a52-3a3f-4e0e-9d5b-0a6a6b1b2c3d",
  name: "Morning",
  items: [pushUps],
  rounds: 2,
  startedAt: at(-10),
  endedAt: at(0),
  results: [{ itemIndex: 0, round: 0, value: 15 }],
  ...over,
});

test("a training item takes a count, a time or a stopwatch, each within its limits", () => {
  assert.ok(trainingItemSchema.safeParse(pushUps).success);
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, target: 0 }).success);
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, target: 501 }).success);
  assert.ok(trainingItemSchema.safeParse({ ...pushUps, mode: "TIME", target: 3600 }).success);
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, mode: "TIME", target: 4 }).success);
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, mode: "TIME", target: 3601 }).success);
  assert.ok(trainingItemSchema.safeParse({ ...pushUps, mode: "STOPWATCH", target: null }).success);
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, mode: "STOPWATCH", target: 30 }).success);
});

test("only an exercise of your own carries a name", () => {
  const own = { ...pushUps, exercise: "CUSTOM" };
  assert.ok(!trainingItemSchema.safeParse(own).success);
  assert.ok(!trainingItemSchema.safeParse({ ...own, name: "   " }).success);
  assert.ok(!trainingItemSchema.safeParse({ ...own, name: "x".repeat(41) }).success);
  assert.equal(trainingItemSchema.parse({ ...own, name: " Rope climb " }).name, "Rope climb");
  assert.ok(!trainingItemSchema.safeParse({ ...pushUps, name: "Extra" }).success);
});

test("a set holds 1 to 12 exercises and 1 to 20 rounds", () => {
  const set = { name: "Morning", items: [pushUps], rounds: 3, restSeconds: 45 };
  assert.ok(trainingSetInputSchema.safeParse(set).success);
  assert.ok(!trainingSetInputSchema.safeParse({ ...set, items: [] }).success);
  assert.ok(trainingSetInputSchema.safeParse({ ...set, items: Array(12).fill(pushUps) }).success);
  assert.ok(!trainingSetInputSchema.safeParse({ ...set, items: Array(13).fill(pushUps) }).success);
  assert.ok(!trainingSetInputSchema.safeParse({ ...set, rounds: 21 }).success);
  assert.ok(!trainingSetInputSchema.safeParse({ ...set, restSeconds: 601 }).success);
});

test("results must belong to the training they came with", () => {
  const ok = (over: object) => trainingSessionCreateSchema.safeParse(session(over)).success;
  assert.ok(ok({}));
  assert.ok(!ok({ results: [] }));
  assert.ok(!ok({ results: [{ itemIndex: 1, round: 0, value: 1 }] }));
  assert.ok(!ok({ results: [{ itemIndex: 0, round: 2, value: 1 }] }));
  const same = { itemIndex: 0, round: 0, value: 1 };
  assert.ok(!ok({ results: [same, same] }));
});

test("a session has believable times", () => {
  const check = (over: object) =>
    checkTrainingSession(trainingSessionCreateSchema.parse(session(over)), now);
  assert.deepEqual(check({}), { ok: true });
  assert.deepEqual(check({ startedAt: at(1), endedAt: at(0) }), { ok: false, reason: "ORDER" });
  assert.deepEqual(check({ startedAt: at(-24 * 60) }), { ok: true });
  assert.deepEqual(check({ startedAt: at(-24 * 60 - 1) }), { ok: false, reason: "TOO_LONG" });
  assert.deepEqual(check({ endedAt: at(5) }), { ok: true });
  assert.deepEqual(check({ endedAt: at(6) }), { ok: false, reason: "FUTURE" });
});
