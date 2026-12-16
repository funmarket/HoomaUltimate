import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { constants, createPublicKey, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createRefereeBoardApi } from "../packages/frontend/src/officiating/api";
import {
  enqueueRecordedCommand,
  pendingRecordingPreparation,
  readRecordingSession,
  pendingRecordedCommands,
  saveRecordingSession,
} from "../packages/frontend/src/officiating/recording-outbox";

import { classifyDeviceCommand, devicePayloadDigest } from "../apps/api/src/modules/officiating/domain/device-sync";

const accountId = "referee-account";
const tournamentId = randomUUID();
const matchId = randomUUID();
const epoch = randomUUID();

test("recording preparation and closure recover after committed responses are lost", async () => {
  const originalFetch = globalThis.fetch;
  let prepResponseDropped = false;
  let closeResponseDropped = false;
  let prepared: {
    epoch: string;
    credentialCiphertext: string;
    serverClockAnchor: string;
    acknowledgedSequence: number;
  } | null = null;
  let savedCloseReceipt: Record<string, unknown> | null = null;
  let closeCommits = 0;
  let sealRequests = 0;
  let rejectSeal = 0;
  const preparationRequests: Array<Record<string, unknown>> = [];
  const recordingToken = randomBytes(32).toString("hex");
  const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (url.endsWith("/recording/prepare")) {
      preparationRequests.push(body);
      if (!prepared) {
        const publicKey = createPublicKey({
          key: Buffer.from(String(body.recoveryPublicKey), "base64url"),
          format: "der" as const,
          type: "spki" as const,
        });
        const credentialCiphertext = publicEncrypt(
          { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
          Buffer.from(recordingToken, "hex"),
        ).toString("base64url");
        prepared = {
          epoch,
          credentialCiphertext,
          serverClockAnchor: new Date().toISOString(),
          acknowledgedSequence: 0,
        };
      }
      if (!prepResponseDropped) {
        prepResponseDropped = true;
        throw new TypeError("simulated lost preparation response after server commit");
      }
      return response(prepared);
    }
    if (url.endsWith("/recording/ack")) {
      return response({
        epoch,
        acceptedSequence: 0,
        acknowledgedSequence: 0,
        boardRevision: 0,
        syncState: "SYNCED",
        closureReceipt: null,
      });
    }
    if (url.endsWith("/recording/close")) {
      assert.equal(body.token, recordingToken);
      if (!savedCloseReceipt) {
        closeCommits += 1;
        savedCloseReceipt = {
          epoch,
          acceptedSequence: 0,
          acknowledgedSequence: 0,
          boardRevision: 0,
          syncState: "CLOSED",
          closureReceipt: { epoch, lastSequence: 0, boardRevision: 1 },
        };
      }
      if (!closeResponseDropped) {
        closeResponseDropped = true;
        throw new TypeError("simulated lost closure response after server commit");
      }
      return response(savedCloseReceipt);
    }
    if (url.endsWith("/period")) {
      sealRequests += 1;
      assert.deepEqual(body, { command: "SEAL_REPORT", expectedRevision: 1 });
      if (rejectSeal) {
        return response({ error: { code: "OFFICIATING_DEVICE_CONFLICT", message: "Refused" } }, rejectSeal);
      }
      return response({ revision: 2, viewer: { role: "OFFICIAL" } });
    }
    if (url.endsWith("/referee")) {
      return response({ revision: 0, viewer: { role: "OFFICIAL" } });
    }
    return response({ error: { code: "NOT_FOUND", message: `Unexpected request ${url}` } }, 404);
  };

  try {
    const firstApi = createRefereeBoardApi({ baseUrl: "http://recording.test" });
    firstApi.setRecordingAccount(accountId);
    await assert.rejects(firstApi.prepareRecording(tournamentId, matchId));
    const persistedIdentity = await pendingRecordingPreparation(accountId, matchId);
    assert.ok(persistedIdentity.deviceId);
    assert.ok(persistedIdentity.recoveryPrivateKey);

    // A fresh API instance models a reload. The retry must use the persisted request identity and key.
    const reloadedApi = createRefereeBoardApi({ baseUrl: "http://recording.test" });
    reloadedApi.setRecordingAccount(accountId);
    const recovered = await reloadedApi.prepareRecording(tournamentId, matchId);
    assert.equal(recovered?.epoch, epoch);
    assert.equal(preparationRequests.length, 2);
    assert.deepEqual(preparationRequests[1], preparationRequests[0]);
    assert.equal(preparationRequests[0]?.deviceId, persistedIdentity.deviceId);
    assert.equal(preparationRequests[0]?.recoveryPublicKey, persistedIdentity.recoveryPublicKey);
    assert.equal(typeof recovered?.credentialCiphertext, "string");
    assert.equal("token" in (recovered ?? {}), false);
    const storedBeforeClose = await readRecordingSession(accountId, matchId);
    assert.equal(storedBeforeClose?.session.token, undefined);
    assert.equal(storedBeforeClose?.session.credentialCiphertext, prepared?.credentialCiphertext);

    const receipt = await reloadedApi.closeRecording(tournamentId, matchId);
    assert.deepEqual(receipt, savedCloseReceipt);
    assert.equal(closeCommits, 1);
    const frozen = await readRecordingSession(accountId, matchId);
    assert.equal(frozen?.frozen, true);
    assert.equal(frozen?.closing, false);
    assert.equal(frozen?.session.epoch, epoch);
    assert.equal(frozen?.session.token, undefined);
    assert.equal(frozen?.session.credentialCiphertext, "");
    assert.equal(frozen?.recoveryPrivateKey, null);
    // Sealing is online-only and must not create a new epoch or enqueue a command.
    const beforeSeal = await pendingRecordedCommands(accountId, matchId);
    for (const refusal of [403, 409]) {
      rejectSeal = refusal;
      await assert.rejects(reloadedApi.period(tournamentId, matchId, {
        command: "SEAL_REPORT", expectedRevision: 1,
      }));
    }
    rejectSeal = 0;
    const sealed = await reloadedApi.period(tournamentId, matchId, {
      command: "SEAL_REPORT", expectedRevision: 1,
    });
    assert.equal(sealed.revision, 2);
    assert.equal(sealRequests, 3);
    assert.equal(preparationRequests.length, 2);
    assert.deepEqual(await pendingRecordedCommands(accountId, matchId), beforeSeal);
    assert.deepEqual(await readRecordingSession(accountId, matchId), frozen);
    await assert.rejects(
      enqueueRecordedCommand(accountId, matchId, {
        kind: "PERIOD",
        payload: { command: "KICKOFF", expectedRevision: 0 },
      }),
      /not open/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("legacy persisted digest recovers after reload, lost response and a later permanent refusal", async () => {
  const originalFetch = globalThis.fetch;
  const match = randomUUID();
  const recording = randomUUID();
  const token = randomBytes(32).toString("hex");
  const preparation = await pendingRecordingPreparation(accountId, match);
  await saveRecordingSession(accountId, match, preparation.deviceId, {
    epoch: recording,
    token,
    serverClockAnchor: new Date().toISOString(),
    acknowledgedSequence: 0,
  }, preparation.recoveryPrivateKey);
  const first = await enqueueRecordedCommand(accountId, match, {
    kind: "EVENT",
    payload: { kind: "GOAL", side: "HOME", playerUserId: null, commandKey: randomUUID(),
      expectedRevision: 0, voidGoal: undefined },
  });
  const second = await enqueueRecordedCommand(accountId, match, {
    kind: "EVENT",
    payload: { kind: "FOUL", side: "AWAY", playerUserId: null, commandKey: randomUUID(),
      expectedRevision: 0 },
  });
  const third = await enqueueRecordedCommand(accountId, match, {
    kind: "EVENT",
    payload: { kind: "GOAL", side: "AWAY", playerUserId: null, commandKey: randomUUID(),
      expectedRevision: 0 },
  });
  const legacy = { ...first, payloadDigest: devicePayloadDigest(first.command) };
  assert.notEqual(legacy.payloadDigest, first.payloadDigest);
  // The old client persisted the undefined property by structured clone, not JSON.
  await new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("hooma-referee-recording", 2);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("commands", "readwrite");
      tx.objectStore("commands").put(legacy);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
  const cursor = { epoch: recording, lastAcceptedSequence: 0, lastAcknowledgedSequence: 0,
    state: "DIRTY_UNCONFIRMED" as const };
  const receipts = new Map<number, { sequence: number; idempotencyKey: string; payloadDigest: string }>();
  const timeline: string[] = [];
  let loseResponse = true;
  let refuseSecond = true;
  let ackCount = 0;
  let invalidAck = true;
  const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const board = () => ({ revision: timeline.length, viewer: { role: "OFFICIAL" }, timeline });
    if (url.endsWith("/referee")) return response(board());
    if (url.endsWith("/recording/commands")) {
      const body = JSON.parse(String(init?.body));
      const expected = [legacy, second, third][body.sequence - 1]!;
      assert.equal(body.epoch, recording);
      assert.equal(body.token, token);
      assert.equal(body.idempotencyKey, expected.idempotencyKey);
      assert.equal(body.recordedAt, expected.recordedAt);
      assert.equal(body.payloadDigest, devicePayloadDigest(body.command));
      const decision = classifyDeviceCommand(cursor, body, receipts.get(body.sequence) ?? null);
      if (decision === "NEW") {
        if (body.sequence === 2 && refuseSecond)
          return response({ error: { code: "OFFICIATING_INVALID_TRANSITION", message: "Invalid match state" } }, 409);
        receipts.set(body.sequence, { sequence: body.sequence, idempotencyKey: body.idempotencyKey,
          payloadDigest: body.payloadDigest });
        cursor.lastAcceptedSequence = body.sequence;
        timeline.push(body.command.payload.commandKey);
      }
      if (loseResponse) { loseResponse = false; throw new TypeError("lost committed response"); }
      return response(board());
    }
    if (url.endsWith("/recording/ack")) {
      ackCount++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.acknowledgedSequence, 3);
      assert.equal(body.outboxRemainingCount, 0);
      if (invalidAck)
        return response({ epoch: recording, acceptedSequence: 3, acknowledgedSequence: 2,
          boardRevision: 3, syncState: "DIRTY_UNCONFIRMED", closureReceipt: null });
      cursor.lastAcknowledgedSequence = 3;
      return response({ epoch: recording, acceptedSequence: 3, acknowledgedSequence: 3,
        boardRevision: 3, syncState: "SYNCED", closureReceipt: null });
    }
    return response({ error: { message: "Unexpected request" } }, 404);
  };
  const reload = () => {
    const api = createRefereeBoardApi({ baseUrl: "http://recording.test" });
    api.setRecordingAccount(accountId);
    return api;
  };
  try {
    await assert.rejects(reload().flushRecording(tournamentId, match), /lost committed response/);
    assert.deepEqual(await pendingRecordedCommands(accountId, match), [legacy, second, third]);
    assert.equal(timeline.length, 1);
    await assert.rejects(reload().flushRecording(tournamentId, match), /Recording #2 was refused/);
    assert.deepEqual(await pendingRecordedCommands(accountId, match), [second, third]);
    assert.equal(timeline.length, 1);
    assert.equal(ackCount, 0);
    // Retries of the same sporting command reuse the existing row and original sequence.
    assert.deepEqual(await enqueueRecordedCommand(accountId, match, second.command), second);
    assert.deepEqual(await pendingRecordedCommands(accountId, match), [second, third]);
    refuseSecond = false;
    await assert.rejects(reload().flushRecording(tournamentId, match), /did not confirm synchronization/);
    assert.equal(timeline.length, 3);
    assert.equal(ackCount, 1);
    invalidAck = false;
    const result = await reload().flushRecording(tournamentId, match);
    assert.equal(result?.revision, 3);
    assert.equal(new Set(timeline).size, 3);
    assert.equal(ackCount, 2);
    assert.deepEqual(await pendingRecordedCommands(accountId, match), []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
