import assert from "node:assert/strict";
import test from "node:test";
import {
  acknowledgeDeviceFlush,
  classifyDeviceCommand,
  closeDeviceRecording,
  devicePayloadDigest,
  hasCurrentDeviceClosure,
  type DeviceRecordingCursor,
} from "../apps/api/src/modules/officiating/domain/device-sync.js";

const cursor: DeviceRecordingCursor = {
  epoch: "recording-epoch-1",
  lastAcceptedSequence: 2,
  lastAcknowledgedSequence: 0,
  state: "DIRTY_UNCONFIRMED",
};
const digest = devicePayloadDigest({ command: "GOAL", side: "HOME" });

test("device retry identity requires matching sequence, idempotency key and payload digest", () => {
  const command = { sequence: 1, idempotencyKey: "command-1", payloadDigest: digest };
  assert.equal(classifyDeviceCommand(cursor, command, command), "IDEMPOTENT_RETRY");
  assert.throws(
    () => classifyDeviceCommand(cursor, { ...command, payloadDigest: "f".repeat(64) }, command),
    /Conflicting device retry/,
  );
  assert.throws(
    () => classifyDeviceCommand(cursor, { ...command, idempotencyKey: "other" }, command),
    /Conflicting device retry/,
  );
  assert.throws(
    () => classifyDeviceCommand(cursor, { ...command, sequence: 4 }, null),
    /Device sequence gap/,
  );
});

test("partial flush stays dirty and closure requires a separate explicit close", () => {
  const partial = acknowledgeDeviceFlush(cursor, {
    acknowledgedSequence: 1,
    outboxRemainingCount: 1,
  });
  assert.equal(partial.cursor.state, "DIRTY_UNCONFIRMED");

  const complete = acknowledgeDeviceFlush(partial.cursor, {
    acknowledgedSequence: 2,
    outboxRemainingCount: 0,
  });
  assert.equal(complete.cursor.state, "SYNCED");
  const closed = closeDeviceRecording(complete.cursor, {
    lastSequence: 2,
    boardRevision: 9,
    now: new Date("2026-12-15T18:01:00.000Z"),
  });
  assert.equal(hasCurrentDeviceClosure(complete.cursor, closed, 9), true);
  assert.equal(hasCurrentDeviceClosure(complete.cursor, closed, 10), false);
  assert.throws(
    () =>
      closeDeviceRecording(partial.cursor, {
        lastSequence: 2,
        boardRevision: 9,
        now: new Date(),
      }),
    /not fully synchronized/,
  );
});

test("payload digest is independent of object key order", () => {
  assert.equal(
    devicePayloadDigest({ side: "HOME", command: "GOAL" }),
    devicePayloadDigest({ command: "GOAL", side: "HOME" }),
  );
});

// The device command digest must bind the JSON payload, not omitted JavaScript properties.
test("client and server agree on optional fields in the recorded JSON command", async () => {
  const { payloadDigest } = await import("../packages/frontend/src/officiating/recording-outbox");
  const command = {
    kind: "EVENT",
    payload: {
      kind: "GOAL",
      side: "HOME",
      playerUserId: null,
      ownGoal: false,
      voidGoal: undefined,
      assistUserId: null,
      expectedRevision: 9,
    },
  };
  const wire = JSON.parse(JSON.stringify(command));
  assert.equal(await payloadDigest(command), devicePayloadDigest(wire));
  assert.equal(await payloadDigest(command), await payloadDigest(wire));
  for (const value of [null, false, true]) {
    assert.notEqual(
      await payloadDigest({ kind: "EVENT", payload: { voidGoal: value } }),
      await payloadDigest({ kind: "EVENT", payload: {} }),
    );
  }
  assert.equal(
    await payloadDigest({
      nested: { absent: undefined, present: false },
      items: [undefined, true],
    }),
    devicePayloadDigest({ nested: { present: false }, items: [null, true] }),
  );
});

test("legacy outbox wire digest is derived without changing persisted command identity", async () => {
  const { payloadDigest, replayPayloadDigest } =
    await import("../packages/frontend/src/officiating/recording-outbox");
  const command = {
    kind: "EVENT" as const,
    payload: {
      kind: "GOAL" as const,
      side: "HOME" as const,
      playerUserId: null,
      commandKey: "original-event",
      expectedRevision: 1,
      voidGoal: undefined,
    },
  };
  const original = {
    id: "original-row",
    sessionKey: "original-session",
    epoch: "original-epoch",
    sequence: 1,
    idempotencyKey: "original-key",
    recordedAt: "2026-12-16T00:00:00.000Z",
    payloadDigest: devicePayloadDigest(command),
    command,
  };
  const before = structuredClone(original);
  const wire = await replayPayloadDigest(original);
  assert.equal(wire, devicePayloadDigest(JSON.parse(JSON.stringify(command))));
  assert.notEqual(wire, original.payloadDigest);
  assert.deepEqual(original, before);
  assert.equal(
    await replayPayloadDigest({ ...original, payloadDigest: await payloadDigest(command) }),
    wire,
  );
  await assert.rejects(
    replayPayloadDigest({ ...original, payloadDigest: "f".repeat(64) }),
    /integrity check failed/,
  );
});
