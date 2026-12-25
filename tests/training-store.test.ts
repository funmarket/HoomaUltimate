import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { HoomaApiError } from "../packages/frontend/src/http";
import type { TrainingApi } from "../packages/frontend/src/training/training-api";
import { newItem } from "../packages/frontend/src/training/training-plans";
import { finishRun, startRun } from "../packages/frontend/src/training/training-run";
import {
  keepRun,
  keepSave,
  readRun,
  sendWaiting,
  waitingKeys,
  type TrainingSave,
} from "../packages/frontend/src/training/training-store";

const PLAN = { name: "Push-ups", items: [newItem("PUSH_UPS")], rounds: 3, restSeconds: 45 };

const { window } = new JSDOM("", { url: "http://localhost/" });
Object.defineProperty(globalThis, "localStorage", { value: window.localStorage });

const save = (key: string): TrainingSave => ({
  kind: "SESSION",
  body: {
    idempotencyKey: key,
    name: "Morning",
    items: PLAN.items,
    rounds: 1,
    startedAt: "2026-12-24T18:00:00.000Z",
    endedAt: "2026-12-24T18:10:00.000Z",
    results: [{ itemIndex: 0, round: 0, value: 5 }],
  },
});
function server(answer: () => unknown) {
  const sent: string[] = [];
  const api = {
    saveSession: async (body: { idempotencyKey: string }) => {
      const result = answer();
      if (result instanceof Error) throw result;
      sent.push(body.idempotencyKey);
    },
  } as unknown as TrainingApi;
  return { api, sent };
}

test("a training finished offline is kept, then sent once", async () => {
  let online = false;
  const { api, sent } = server(() => (online ? null : new TypeError("Failed to fetch")));
  keepSave("ana", save("one"));
  await sendWaiting("ana", api);
  assert.equal(waitingKeys("ana").length, 1);
  online = true;
  await Promise.all([sendWaiting("ana", api), sendWaiting("ana", api)]);
  assert.deepEqual(sent, ["one"]);
  assert.equal(waitingKeys("ana").length, 0);
});

test("another account neither sees nor sends it", async () => {
  const { api, sent } = server(() => null);
  keepSave("ana", save("two"));
  keepRun("ana", startRun(PLAN, "run", 1));
  await sendWaiting("ben", api);
  assert.deepEqual(sent, []);
  assert.equal(readRun("ben"), null);
  assert.equal(readRun("ana")?.key, "run");
  await sendWaiting("ana", api);
  assert.deepEqual(sent, ["two"]);
});

test("a refused save is dropped with its reason; a signed-out one waits", async () => {
  keepSave("ana", save("three"));
  const signedOut = server(() => new HoomaApiError("Sign in", 401, "AUTH_REQUIRED"));
  assert.equal(await sendWaiting("ana", signedOut.api), null);
  assert.equal(waitingKeys("ana").length, 1);
  const refused = server(() => new HoomaApiError("Not possible", 400));
  assert.equal(await sendWaiting("ana", refused.api), "Not possible");
  assert.equal(waitingKeys("ana").length, 0);
});

test("a training in progress survives the app being closed", () => {
  const plan = { name: "Run", items: [newItem("RUN")], rounds: 1, restSeconds: 0 };
  keepRun("ana", startRun(plan, "run", 1_000));
  const back = finishRun(readRun("ana")!, 61_000);
  assert.equal(back.results[0]?.value, 60);
  keepRun("ana", null);
  assert.equal(readRun("ana"), null);
});
