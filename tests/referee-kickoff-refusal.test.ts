import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createRefereeBoardApi } from "../packages/frontend/src/officiating/api";
import { HoomaApiError } from "../packages/frontend/src/http";
import {
  blockRecordedCommand,
  enqueueRecordedCommand,
  pendingRecordedCommands,
  pendingRecordingPreparation,
  readRecordingSession,
  saveRecordingSession,
  type RecordedCommand,
} from "../packages/frontend/src/officiating/recording-outbox";

const account = "kickoff-referee";
const tournamentId = randomUUID();
const kickoff = (): RecordedCommand => ({
  kind: "PERIOD",
  payload: { command: "KICKOFF", expectedRevision: 0, commandKey: randomUUID() },
});

async function openRecording(matchId: string) {
  const preparation = await pendingRecordingPreparation(account, matchId);
  await saveRecordingSession(
    account,
    matchId,
    preparation.deviceId,
    {
      epoch: randomUUID(),
      token: randomBytes(32).toString("hex"),
      serverClockAnchor: new Date().toISOString(),
      acknowledgedSequence: 0,
    },
    preparation.recoveryPrivateKey,
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("an online Kick off the server refuses with 409 never locks the recording", async () => {
  const original = globalThis.fetch;
  const matchId = randomUUID();
  await openRecording(matchId);
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/period"))
      return json(
        { error: { code: "OFFICIATING_NOT_READY", message: "Set a home and away side." } },
        409,
      );
    return json({ revision: 0, viewer: { role: "OFFICIAL" } });
  };
  try {
    const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
    api.setRecordingAccount(account);
    await assert.rejects(
      api.period(tournamentId, matchId, { command: "KICKOFF", expectedRevision: 0 } as never),
      (cause: unknown) =>
        cause instanceof HoomaApiError &&
        cause.status === 409 &&
        /home and away/.test(cause.message),
    );
    const session = await readRecordingSession(account, matchId);
    assert.equal(session?.blocked, undefined);
    assert.equal(session?.lastSequence, 0);
    assert.equal((await pendingRecordedCommands(account, matchId)).length, 0);
    // The next Kick off is recorded again from sequence 1, not rejected as "blocked".
    const retry = await enqueueRecordedCommand(account, matchId, kickoff());
    assert.equal(retry.sequence, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("Kick off goes live even when a refused Kick off is blocking the recording", async () => {
  const original = globalThis.fetch;
  const matchId = randomUUID();
  await openRecording(matchId);
  const row = await enqueueRecordedCommand(account, matchId, kickoff());
  await blockRecordedCommand(row, 409, "OFFICIATING_NOT_READY");
  let periodCalls = 0;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/period")) periodCalls++;
    return json({ revision: 1, viewer: { role: "OFFICIAL" } });
  };
  try {
    const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
    api.setRecordingAccount(account);
    await api.period(tournamentId, matchId, { command: "KICKOFF", expectedRevision: 0 } as never);
    assert.equal(periodCalls, 1);
    assert.equal((await readRecordingSession(account, matchId))?.blocked, undefined);
    assert.equal((await pendingRecordedCommands(account, matchId)).length, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("a persisted block on a refused Kick off is cleared with one tap", async () => {
  const matchId = randomUUID();
  await openRecording(matchId);
  const row = await enqueueRecordedCommand(account, matchId, kickoff());
  await blockRecordedCommand(row, 409, "OFFICIATING_NOT_READY");
  const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
  api.setRecordingAccount(account);
  assert.equal(await api.discardRefusedKickoff(matchId), true);
  const session = await readRecordingSession(account, matchId);
  assert.equal(session?.blocked, undefined);
  assert.equal(session?.lastSequence, 0);
  assert.equal((await pendingRecordedCommands(account, matchId)).length, 0);
});

test("discard never removes a sporting event or a device-identity conflict", async () => {
  const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
  api.setRecordingAccount(account);

  const eventMatch = randomUUID();
  await openRecording(eventMatch);
  const event = await enqueueRecordedCommand(account, eventMatch, {
    kind: "EVENT",
    payload: {
      kind: "GOAL",
      side: "HOME",
      playerUserId: null,
      commandKey: randomUUID(),
      expectedRevision: 0,
    },
  });
  await blockRecordedCommand(event, 409, "OFFICIATING_INVALID_TRANSITION");
  assert.equal(await api.discardRefusedKickoff(eventMatch), false);
  assert.equal((await pendingRecordedCommands(account, eventMatch)).length, 1);

  const conflictMatch = randomUUID();
  await openRecording(conflictMatch);
  const row = await enqueueRecordedCommand(account, conflictMatch, kickoff());
  await blockRecordedCommand(row, 409, "OFFICIATING_DEVICE_CONFLICT");
  assert.equal(await api.discardRefusedKickoff(conflictMatch), false);
  assert.ok((await readRecordingSession(account, conflictMatch))?.blocked);
});

test("Kick off still goes live when local recording storage is unavailable", async () => {
  const original = globalThis.fetch;
  const originalOpen = indexedDB.open;
  let periodCalls = 0;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/period")) periodCalls++;
    return json({ revision: 1, viewer: { role: "OFFICIAL" } });
  };
  indexedDB.open = () => {
    throw new Error("IndexedDB unavailable");
  };
  try {
    const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
    api.setRecordingAccount(account);
    await api.period(tournamentId, randomUUID(), {
      command: "KICKOFF",
      expectedRevision: 0,
    } as never);
    assert.equal(periodCalls, 1);
  } finally {
    indexedDB.open = originalOpen;
    globalThis.fetch = original;
  }
});

test("Kick off goes live even with an older queued event or a device-identity block", async () => {
  const original = globalThis.fetch;
  const matchId = randomUUID();
  await openRecording(matchId);
  const event = await enqueueRecordedCommand(account, matchId, {
    kind: "EVENT",
    payload: {
      kind: "GOAL",
      side: "HOME",
      playerUserId: null,
      commandKey: randomUUID(),
      expectedRevision: 0,
    },
  });
  await blockRecordedCommand(event, 409, "OFFICIATING_DEVICE_CONFLICT");
  let periodCalls = 0;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/period")) periodCalls++;
    return json({ revision: 1, viewer: { role: "OFFICIAL" } });
  };
  try {
    const api = createRefereeBoardApi({ baseUrl: "http://kickoff.test" });
    api.setRecordingAccount(account);
    await api.period(tournamentId, matchId, { command: "KICKOFF", expectedRevision: 0 } as never);
    assert.equal(periodCalls, 1);
    // The recorded event is preserved for its own resolution.
    assert.equal((await pendingRecordedCommands(account, matchId)).length, 1);
  } finally {
    globalThis.fetch = original;
  }
});
