import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  createRefereeBoardApi,
  RecordedOfflineError,
} from "../packages/frontend/src/officiating/api";
import { queuedActions } from "../packages/frontend/src/officiating/offline-queue";
import { HoomaApiError } from "../packages/frontend/src/http";

const account = "offline-queue-referee";
const tournamentId = randomUUID();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function setOnline(value: boolean) {
  Object.defineProperty(globalThis, "navigator", { value: { onLine: value }, configurable: true });
}

async function withNetwork(
  online: boolean,
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
  run: () => Promise<void>,
) {
  const original = globalThis.fetch;
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  setOnline(online);
  globalThis.fetch = async (input, init) => handler(String(input), init);
  try {
    await run();
  } finally {
    globalThis.fetch = original;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  }
}

const stateBody = { revision: 0, viewer: { role: "OFFICIAL" } };

test("an action made offline is saved on this device and not sent", async () => {
  const matchId = randomUUID();
  const sent: string[] = [];
  await withNetwork(
    false,
    (url) => {
      sent.push(url);
      return json(stateBody);
    },
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(
        api.stoppage(tournamentId, matchId, { minute: 10 } as never),
        (cause: unknown) =>
          cause instanceof RecordedOfflineError &&
          cause.localOnly &&
          /Saved on this device/.test(cause.message),
      );
      assert.deepEqual(sent, []);
      const saved = await queuedActions(account, matchId);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].path, "/stoppage");
    },
  );
});

test("a Kick off goes live even while earlier actions are still queued", async () => {
  const matchId = randomUUID();
  const sent: string[] = [];
  await withNetwork(
    false,
    () => json(stateBody),
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(api.stoppage(tournamentId, matchId, { minute: 5 } as never));
    },
  );
  await withNetwork(
    true,
    (url) => {
      sent.push(url);
      return json(stateBody);
    },
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await api.period(tournamentId, matchId, { command: "KICKOFF", expectedRevision: 0 } as never);
    },
  );
  assert.equal(sent.length, 1);
  assert.match(sent[0], /\/period$/);
  // The earlier queued action is still saved and is sent on the next sync.
  assert.equal((await queuedActions(account, matchId)).length, 1);
});

test("reconnecting replays saved actions in order and empties the queue", async () => {
  const matchId = randomUUID();
  await withNetwork(
    false,
    () => json(stateBody),
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(api.stoppage(tournamentId, matchId, { minute: 1 } as never));
      await assert.rejects(api.addedTime(tournamentId, matchId, { minutes: 2 } as never));
    },
  );
  const order: string[] = [];
  await withNetwork(
    true,
    (url) => {
      order.push(url.replace(/^.*\/referee/, ""));
      return json(stateBody);
    },
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await api.flushRecording(tournamentId, matchId, account);
    },
  );
  assert.deepEqual(order, ["/stoppage", "/added-time"]);
  assert.equal((await queuedActions(account, matchId)).length, 0);
});

test("a refused queued action is dropped and the rest stay queued", async () => {
  const matchId = randomUUID();
  await withNetwork(
    false,
    () => json(stateBody),
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(api.stoppage(tournamentId, matchId, { minute: 1 } as never));
      await assert.rejects(api.stoppage(tournamentId, matchId, { minute: 2 } as never));
    },
  );
  await withNetwork(
    true,
    () => json({ error: { code: "OFFICIATING_NOT_READY", message: "Not allowed." } }, 409),
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(
        api.flushRecording(tournamentId, matchId, account),
        (cause: unknown) => cause instanceof HoomaApiError && cause.status === 409,
      );
    },
  );
  assert.equal((await queuedActions(account, matchId)).length, 1);
});

test("an action that cannot reach the server is saved, not lost", async () => {
  const matchId = randomUUID();
  await withNetwork(
    true,
    () => {
      throw new TypeError("Failed to fetch");
    },
    async () => {
      const api = createRefereeBoardApi({ baseUrl: "http://queue.test" });
      api.setRecordingAccount(account);
      await assert.rejects(
        api.recordEvent(tournamentId, matchId, { kind: "GOAL" } as never),
        RecordedOfflineError,
      );
    },
  );
  assert.equal((await queuedActions(account, matchId)).length, 1);
});
