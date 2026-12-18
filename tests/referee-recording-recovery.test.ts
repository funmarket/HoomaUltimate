import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { constants, createPublicKey, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createRefereeBoardApi } from "../packages/frontend/src/officiating/api";
import {
  enqueueRecordedCommand,
  blockRecordedCommand,
  pendingRecordingPreparation,
  readRecordingSession,
  pendingRecordedCommands,
  saveRecordingSession,
  removeRecordedCommand,
} from "../packages/frontend/src/officiating/recording-outbox";

import {
  classifyDeviceCommand,
  devicePayloadDigest,
} from "../apps/api/src/modules/officiating/domain/device-sync";

const accountId = "referee-account";
const tournamentId = randomUUID();
const matchId = randomUUID();
const epoch = randomUUID();

test("recording preparation and closure recover after committed responses are lost", async () => {
  const originalFetch = globalThis.fetch;
  let prepResponseDropped = false;
  let closeResponseDropped = false;
  let invalidClosure = true;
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
      if (invalidClosure) return response({ ...savedCloseReceipt, acknowledgedSequence: 1 });
      return response(savedCloseReceipt);
    }
    if (url.endsWith("/period")) {
      sealRequests += 1;
      assert.deepEqual(body, { command: "SEAL_REPORT", expectedRevision: 1 });
      if (rejectSeal) {
        return response(
          { error: { code: "OFFICIATING_DEVICE_CONFLICT", message: "Refused" } },
          rejectSeal,
        );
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

    await assert.rejects(
      reloadedApi.period(tournamentId, matchId, {
        command: "SEAL_REPORT",
        expectedRevision: 1,
      }),
      /close the original recording/,
    );
    assert.equal(sealRequests, 0);
    assert.deepEqual(await readRecordingSession(accountId, matchId), storedBeforeClose);
    await assert.rejects(
      reloadedApi.closeRecording(tournamentId, matchId),
      /did not confirm closure/,
    );
    const afterInvalidReceipt = await readRecordingSession(accountId, matchId);
    assert.equal(afterInvalidReceipt?.frozen, false);
    assert.equal(afterInvalidReceipt?.closing, true);
    assert.ok(afterInvalidReceipt?.recoveryPrivateKey);
    invalidClosure = false;
    const receipt = await reloadedApi.closeRecording(tournamentId, matchId);
    assert.deepEqual(receipt, savedCloseReceipt);
    assert.equal(closeCommits, 1);
    const frozen = await readRecordingSession(accountId, matchId);
    assert.equal(frozen?.frozen, true);
    assert.equal(frozen?.closing, false);
    assert.equal(frozen?.session.epoch, epoch);
    assert.deepEqual(frozen?.closureReceipt, receipt?.closureReceipt);
    assert.deepEqual(
      await saveRecordingSession(
        accountId,
        matchId,
        persistedIdentity.deviceId,
        recovered!,
        persistedIdentity.recoveryPrivateKey,
      ),
      frozen,
    );
    assert.equal(frozen?.session.token, undefined);
    assert.equal(frozen?.session.credentialCiphertext, "");
    assert.equal(frozen?.recoveryPrivateKey, null);
    // Sealing is online-only and must not create a new epoch or enqueue a command.
    const beforeSeal = await pendingRecordedCommands(accountId, matchId);
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: false },
    });
    try {
      await assert.rejects(
        reloadedApi.period(tournamentId, matchId, { command: "SEAL_REPORT", expectedRevision: 1 }),
        /Reconnect before submitting or sealing/,
      );
      assert.equal(sealRequests, 0, "an offline seal must never reach the server");
      await assert.rejects(reloadedApi.closeRecording(tournamentId, matchId), /Reconnect/);
      assert.deepEqual(await pendingRecordedCommands(accountId, matchId), beforeSeal);
    } finally {
      if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
      else Reflect.deleteProperty(globalThis, "navigator");
    }
    for (const refusal of [403, 409]) {
      rejectSeal = refusal;
      await assert.rejects(
        reloadedApi.period(tournamentId, matchId, {
          command: "SEAL_REPORT",
          expectedRevision: 1,
        }),
      );
    }
    rejectSeal = 0;
    const sealed = await reloadedApi.period(tournamentId, matchId, {
      command: "SEAL_REPORT",
      expectedRevision: 1,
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

for (const refuseSecond of [false, true]) {
  test(`previously refused legacy digest recovers after reload and lost response (${refuseSecond ? "later permanent refusal blocks" : "acknowledgment recovery"})`, async () => {
    const originalFetch = globalThis.fetch;
    const match = randomUUID();
    const recording = randomUUID();
    const token = randomBytes(32).toString("hex");
    const preparation = await pendingRecordingPreparation(accountId, match);
    await saveRecordingSession(
      accountId,
      match,
      preparation.deviceId,
      {
        epoch: recording,
        token,
        serverClockAnchor: new Date().toISOString(),
        acknowledgedSequence: 0,
      },
      preparation.recoveryPrivateKey,
    );
    const first = await enqueueRecordedCommand(accountId, match, {
      kind: "EVENT",
      payload: {
        kind: "GOAL",
        side: "HOME",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: 0,
        voidGoal: undefined,
      },
    });
    const second = await enqueueRecordedCommand(accountId, match, {
      kind: "EVENT",
      payload: {
        kind: "FOUL",
        side: "AWAY",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: 0,
      },
    });
    const third = await enqueueRecordedCommand(accountId, match, {
      kind: "EVENT",
      payload: {
        kind: "GOAL",
        side: "AWAY",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: 0,
      },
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
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
    assert.deepEqual(await enqueueRecordedCommand(accountId, match, second.command), second);
    await blockRecordedCommand(legacy, 409, "OFFICIATING_DEVICE_CONFLICT");
    const cursor = {
      epoch: recording,
      lastAcceptedSequence: 0,
      lastAcknowledgedSequence: 0,
      state: "DIRTY_UNCONFIRMED" as const,
    };
    const receipts = new Map<
      number,
      { sequence: number; idempotencyKey: string; payloadDigest: string }
    >();
    const timeline: string[] = [];
    let loseResponse = true;
    let refuseOnServer = refuseSecond;
    let throttleRetry = !refuseSecond;
    let commandRequests = 0;
    let closeRequests = 0;
    let sealRequests = 0;
    let ackCount = 0;
    let invalidAck = true;
    let invalidCommandReceipt = !refuseSecond;
    const response = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const board = () => ({ revision: timeline.length, viewer: { role: "OFFICIAL" }, timeline });
      if (url.endsWith("/referee")) return response(board());
      if (url.endsWith("/recording/commands")) {
        commandRequests++;
        if (!loseResponse && throttleRetry) {
          throttleRetry = false;
          return response({ error: { message: "Throttled" } }, 429);
        }
        const body = JSON.parse(String(init?.body));
        const expected = [legacy, second, third][body.sequence - 1]!;
        assert.equal(body.epoch, recording);
        assert.equal(body.token, token);
        assert.equal(body.idempotencyKey, expected.idempotencyKey);
        assert.equal(body.recordedAt, expected.recordedAt);
        if (body.payloadDigest !== devicePayloadDigest(body.command)) {
          assert.equal(body.sequence, 1);
          assert.equal(
            body.receiptOnly,
            true,
            "legacy identity checks never replay a sporting action",
          );
          assert.equal(body.payloadDigest, legacy.payloadDigest);
          return response(
            {
              error: {
                code: "OFFICIATING_DEVICE_CONFLICT",
                message: "Legacy payload digest mismatch",
              },
            },
            409,
          );
        }
        assert.equal(body.payloadDigest, devicePayloadDigest(body.command));
        const decision = classifyDeviceCommand(cursor, body, receipts.get(body.sequence) ?? null);
        if (decision === "NEW") {
          if (body.sequence === 2 && refuseOnServer)
            return response(
              { error: { code: "OFFICIATING_INVALID_TRANSITION", message: "Invalid match state" } },
              409,
            );
          receipts.set(body.sequence, {
            sequence: body.sequence,
            idempotencyKey: body.idempotencyKey,
            payloadDigest: body.payloadDigest,
          });
          cursor.lastAcceptedSequence = body.sequence;
          timeline.push(body.command.payload.commandKey);
        }
        if (loseResponse) {
          loseResponse = false;
          throw new TypeError("lost committed response");
        }
        const proof = {
          ...receipts.get(body.sequence),
          epoch: recording,
          boardRevision: body.sequence,
        };
        if (invalidCommandReceipt) {
          invalidCommandReceipt = false;
          return response({ ...board(), deviceCommandReceipt: { ...proof, sequence: 99 } });
        }
        return response({ ...board(), deviceCommandReceipt: proof });
      }
      if (url.endsWith("/recording/ack")) {
        ackCount++;
        const body = JSON.parse(String(init?.body));
        assert.equal(body.acknowledgedSequence, 3);
        assert.equal(body.outboxRemainingCount, 0);
        if (invalidAck)
          return response({
            epoch: recording,
            acceptedSequence: 3,
            acknowledgedSequence: 2,
            boardRevision: 3,
            syncState: "DIRTY_UNCONFIRMED",
            closureReceipt: null,
          });
        cursor.lastAcknowledgedSequence = 3;
        return response({
          epoch: recording,
          acceptedSequence: 3,
          acknowledgedSequence: 3,
          boardRevision: 3,
          syncState: "SYNCED",
          closureReceipt: null,
        });
      }
      if (url.endsWith("/recording/close")) closeRequests++;
      if (url.endsWith("/period")) sealRequests++;
      return response({ error: { message: "Unexpected request" } }, 404);
    };
    const reload = () => {
      const api = createRefereeBoardApi({ baseUrl: "http://recording.test" });
      api.setRecordingAccount(accountId);
      return api;
    };
    try {
      await assert.rejects(
        enqueueRecordedCommand(accountId, match, second.command),
        /not recorded/,
      );
      assert.deepEqual(await pendingRecordedCommands(accountId, match), [legacy, second, third]);
      await assert.rejects(reload().flushRecording(tournamentId, match), /lost committed response/);
      assert.deepEqual(await pendingRecordedCommands(accountId, match), [legacy, second, third]);
      assert.equal(timeline.length, 1);
      if (refuseSecond) {
        await assert.rejects(
          reload().flushRecording(tournamentId, match),
          /Recording #2 was refused/,
        );
        assert.deepEqual(await pendingRecordedCommands(accountId, match), [second, third]);
        const blocked = await readRecordingSession(accountId, match);
        assert.deepEqual(blocked?.blocked, {
          epoch: second.epoch,
          sequence: second.sequence,
          idempotencyKey: second.idempotencyKey,
          payloadDigest: second.payloadDigest,
          status: 409,
          code: "OFFICIATING_INVALID_TRANSITION",
        });
        assert.equal(timeline.length, 1);
        assert.equal(ackCount, 0);
        const requestsAtBlock = commandRequests;
        // Even if the server would now allow the action, reconnect/reload must not send it.
        refuseOnServer = false;
        const fresh = reload();
        assert.equal((await fresh.state(tournamentId, match)).revision, 1);
        await assert.rejects(fresh.flushRecording(tournamentId, match), /Recording #2 was refused/);
        await assert.rejects(
          reload().flushRecording(tournamentId, match),
          /Recording #2 was refused/,
        );
        await assert.rejects(
          fresh.prepareRecording(tournamentId, match),
          /Recording #2 was refused/,
        );
        await assert.rejects(fresh.closeRecording(tournamentId, match), /Recording #2 was refused/);
        await assert.rejects(
          fresh.period(tournamentId, match, {
            command: "SEAL_REPORT",
            expectedRevision: 1,
          }),
          /Recording #2 was refused/,
        );
        await assert.rejects(
          enqueueRecordedCommand(accountId, match, second.command),
          /not recorded/,
        );
        await assert.rejects(removeRecordedCommand(second), /Recording #2 was refused/);
        await assert.rejects(
          saveRecordingSession(
            accountId,
            match,
            preparation.deviceId,
            {
              epoch: randomUUID(),
              token,
              serverClockAnchor: new Date().toISOString(),
              acknowledgedSequence: 0,
            },
            preparation.recoveryPrivateKey,
          ),
          /Recording #2 was refused/,
        );
        assert.equal(await readRecordingSession("other-account", match), null);
        assert.deepEqual(await readRecordingSession(accountId, match), blocked);
        assert.deepEqual(await pendingRecordedCommands(accountId, match), [second, third]);
        assert.equal(commandRequests, requestsAtBlock);
        assert.equal(timeline.length, 1);
        assert.equal(ackCount, 0);
        assert.equal(closeRequests, 0);
        assert.equal(sealRequests, 0);
        return;
      }
      await assert.rejects(reload().flushRecording(tournamentId, match), /Throttled/);
      assert.deepEqual(await pendingRecordedCommands(accountId, match), [legacy, second, third]);
      assert.equal((await readRecordingSession(accountId, match))?.blocked, undefined);
      await assert.rejects(
        reload().flushRecording(tournamentId, match),
        /No matching server receipt/,
      );
      assert.deepEqual(await pendingRecordedCommands(accountId, match), [legacy, second, third]);
      assert.equal(
        timeline.length,
        1,
        "invalid receipt never releases a command or the later sequences",
      );
      assert.equal(ackCount, 0);
      await assert.rejects(
        reload().flushRecording(tournamentId, match),
        /did not confirm synchronization/,
      );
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
}

const quickCommands = [
  ["fast second-half restart", "TOURNAMENT", { command: "START_SECOND_HALF" }],
  ["private named goal", "PRIVATE", { kind: "GOAL", side: "HOME", playerUserId: "external-home" }],
  ["private unknown scorer", "PRIVATE", { kind: "GOAL", side: "HOME", playerUserId: null }],
  ["private named foul", "PRIVATE", { kind: "FOUL", side: "HOME", playerUserId: "external-home" }],
  ["private team-only foul", "PRIVATE", { kind: "FOUL", side: "HOME", playerUserId: null }],
  [
    "private linked yellow card",
    "PRIVATE",
    {
      kind: "CARD",
      cardKind: "YELLOW",
      side: "HOME",
      playerUserId: "external-home",
      foulEventId: randomUUID(),
    },
  ],
  [
    "private unlinked red card",
    "PRIVATE",
    {
      kind: "CARD",
      cardKind: "RED",
      side: "AWAY",
      playerUserId: "external-away",
    },
  ],
] as const;

for (const [label, context, payload] of quickCommands)
  test(`a slow preparation does not place the ${label} in the server's future`, async (t) => {
    const account = randomUUID();
    const fixture = randomUUID();
    const sessionId = randomUUID();
    const token = randomBytes(32).toString("hex");
    const zero = Date.parse("2026-12-18T15:10:00.000Z");
    const iso = (offset: number) => new Date(zero + offset).toISOString();
    t.mock.timers.enable({ apis: ["Date"], now: zero });
    const response = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    const phase = context === "PRIVATE" ? "FIRST_HALF" : "SECOND_HALF";
    const requests: Array<Record<string, unknown>> = [];
    let accepted: Record<string, unknown> | undefined;
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (url.endsWith("/recording/prepare")) {
        assert.equal(body.clientClockAnchor, iso(0));
        const publicKey = createPublicKey({
          key: Buffer.from(String(body.recoveryPublicKey), "base64url"),
          format: "der" as const,
          type: "spki" as const,
        });
        const credentialCiphertext = publicEncrypt(
          { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
          Buffer.from(token, "hex"),
        ).toString("base64url");
        // One slow prepare, then the same browser sends a fast, legitimate restart.
        t.mock.timers.setTime(zero + 310);
        return response({
          epoch: sessionId,
          credentialCiphertext,
          serverClockAnchor: iso(286),
          serverSampledAt: iso(301),
          acknowledgedSequence: 0,
        });
      }
      if (url.endsWith("/recording/commands")) {
        requests.push(body);
        const mapped = Date.parse(iso(286)) + (Date.parse(String(body.recordedAt)) - zero);
        if (mapped > zero + 405) {
          return response(
            { error: { code: "OFFICIATING_DEVICE_CONFLICT", message: "Future timestamp" } },
            409,
          );
        }
        if (!accepted) {
          accepted = {
            epoch: sessionId,
            sequence: body.sequence,
            idempotencyKey: body.idempotencyKey,
            payloadDigest: body.payloadDigest,
            boardRevision: 11,
          };
          throw new TypeError("response lost after the restart committed");
        }
        return response({ phase, revision: 11, deviceCommandReceipt: accepted });
      }
      if (url.endsWith("/recording/ack")) {
        return response({
          epoch: sessionId,
          acceptedSequence: 1,
          acknowledgedSequence: 1,
          boardRevision: 11,
          syncState: "SYNCED",
          closureReceipt: null,
        });
      }
      return response({
        phase: accepted ? phase : context === "PRIVATE" ? "FIRST_HALF" : "HALF_TIME",
        revision: accepted ? 11 : 10,
      });
    });

    const api = createRefereeBoardApi({ baseUrl: "http://recording.test" }, context);
    api.setRecordingAccount(account);
    await api.prepareRecording(tournamentId, fixture);
    t.mock.timers.setTime(zero + 400);
    await assert.rejects(
      "command" in payload
        ? api.period(tournamentId, fixture, { ...payload, expectedRevision: 10 })
        : api.recordEvent(tournamentId, fixture, {
            ...payload,
            commandKey: randomUUID(),
            expectedRevision: 10,
          }),
      /synchronization pending|synchronization is pending/i,
    );
    const before = await pendingRecordedCommands(account, fixture);
    assert.equal(before.length, 1);
    assert.equal(before[0]?.recordedAt, iso(105));
    assert.equal(before[0]?.deviceRecordedAt, iso(400));

    const reloaded = createRefereeBoardApi({ baseUrl: "http://recording.test" }, context);
    reloaded.setRecordingAccount(account);
    const result = await reloaded.flushRecording(tournamentId, fixture);
    assert.equal(result?.phase, phase);
    assert.equal(requests.length, 2);
    assert.equal(requests[0]?.sequence, 1);
    assert.equal(requests[1]?.idempotencyKey, requests[0]?.idempotencyKey);
    assert.equal(requests[1]?.recordedAt, requests[0]?.recordedAt);
    assert.equal((await pendingRecordedCommands(account, fixture)).length, 0);
  });
