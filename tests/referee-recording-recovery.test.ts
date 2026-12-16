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
} from "../packages/frontend/src/officiating/recording-outbox";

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
