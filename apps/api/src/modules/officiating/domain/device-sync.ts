import { createHash } from "node:crypto";

export type DeviceSyncState = "CLEAN" | "DIRTY_UNCONFIRMED" | "SYNCED";

export interface DeviceRecordingCursor {
  readonly epoch: string;
  readonly lastAcceptedSequence: number;
  readonly lastAcknowledgedSequence: number;
  readonly state: DeviceSyncState;
}

export interface DeviceCommandIdentity {
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly payloadDigest: string;
}

export type DeviceRetryDecision = "NEW" | "IDEMPOTENT_RETRY";

/** Canonical digest used to bind a sequence receipt to the exact command payload. */
export function devicePayloadDigest(payload: unknown): string {
  return createHash("sha256")
    .update(stableJson(withoutExpectedRevision(payload)))
    .digest("hex");
}

/**
 * Classifies an incoming sequence against the durable recording cursor.
 * A repeated acknowledged sequence is safe only when both the key and digest match its receipt.
 */
export function classifyDeviceCommand(
  cursor: DeviceRecordingCursor,
  command: DeviceCommandIdentity,
  receipt: DeviceCommandIdentity | null,
): DeviceRetryDecision {
  if (!Number.isSafeInteger(command.sequence) || command.sequence < 1) {
    throw new Error("Invalid device sequence");
  }
  if (!command.idempotencyKey || !/^[a-f0-9]{64}$/i.test(command.payloadDigest)) {
    throw new Error("Invalid device command identity");
  }
  if (command.sequence <= cursor.lastAcknowledgedSequence) {
    if (
      receipt &&
      receipt.sequence === command.sequence &&
      receipt.idempotencyKey === command.idempotencyKey &&
      receipt.payloadDigest === command.payloadDigest
    ) {
      return "IDEMPOTENT_RETRY";
    }
    throw new Error("Conflicting device retry");
  }
  if (command.sequence <= cursor.lastAcceptedSequence) {
    if (
      receipt &&
      receipt.sequence === command.sequence &&
      receipt.idempotencyKey === command.idempotencyKey &&
      receipt.payloadDigest === command.payloadDigest
    ) {
      return "IDEMPOTENT_RETRY";
    }
    throw new Error("Conflicting device retry");
  }
  if (command.sequence !== cursor.lastAcceptedSequence + 1) {
    throw new Error("Device sequence gap");
  }
  if (receipt) {
    if (
      receipt.sequence === command.sequence &&
      receipt.idempotencyKey === command.idempotencyKey &&
      receipt.payloadDigest === command.payloadDigest
    ) {
      return "IDEMPOTENT_RETRY";
    }
    throw new Error("Conflicting device retry");
  }
  return "NEW";
}

export interface DeviceFlushAcknowledgement {
  readonly cursor: DeviceRecordingCursor;
  readonly acknowledgedSequence: number;
  readonly outboxRemainingCount: number;
}

export interface DeviceClosureReceipt {
  readonly epoch: string;
  readonly lastSequence: number;
  readonly boardRevision: number;
  readonly closedAt: Date;
}

/**
 * A flush is synchronized only when the authenticated server explicitly observes an empty outbox.
 * Partial acceptance advances the watermark but never closes the original recording.
 */
export function acknowledgeDeviceFlush(
  cursor: DeviceRecordingCursor,
  input: {
    readonly acknowledgedSequence: number;
    readonly outboxRemainingCount: number;
  },
): DeviceFlushAcknowledgement {
  if (
    !Number.isSafeInteger(input.acknowledgedSequence) ||
    input.acknowledgedSequence < cursor.lastAcknowledgedSequence ||
    input.acknowledgedSequence > cursor.lastAcceptedSequence ||
    !Number.isSafeInteger(input.outboxRemainingCount) ||
    input.outboxRemainingCount < 0
  ) {
    throw new Error("Invalid device flush acknowledgement");
  }
  const fullyAcknowledged =
    input.outboxRemainingCount === 0 && input.acknowledgedSequence === cursor.lastAcceptedSequence;
  const next: DeviceRecordingCursor = {
    ...cursor,
    lastAcknowledgedSequence: input.acknowledgedSequence,
    state: fullyAcknowledged ? "SYNCED" : "DIRTY_UNCONFIRMED",
  };
  return {
    cursor: next,
    acknowledgedSequence: input.acknowledgedSequence,
    outboxRemainingCount: input.outboxRemainingCount,
  };
}

/**
 * Creates a positive closure receipt only after an explicit close from the authenticated original device.
 * The caller must persist this receipt under the same owner-first Board lock as finalization checks.
 */
export function closeDeviceRecording(
  cursor: DeviceRecordingCursor,
  input: { readonly lastSequence: number; readonly boardRevision: number; readonly now: Date },
): DeviceClosureReceipt {
  if (
    cursor.state !== "SYNCED" ||
    cursor.lastAcknowledgedSequence !== cursor.lastAcceptedSequence ||
    input.lastSequence !== cursor.lastAcceptedSequence
  ) {
    throw new Error("Device recording is not fully synchronized");
  }
  return {
    epoch: cursor.epoch,
    lastSequence: input.lastSequence,
    boardRevision: input.boardRevision,
    closedAt: input.now,
  };
}

/** A closure proof applies only to the exact recording epoch, sequence and Board revision. */
export function hasCurrentDeviceClosure(
  cursor: DeviceRecordingCursor,
  receipt: DeviceClosureReceipt | null,
  boardRevision: number,
): boolean {
  return Boolean(
    receipt &&
    cursor.state === "SYNCED" &&
    receipt.epoch === cursor.epoch &&
    receipt.lastSequence === cursor.lastAcceptedSequence &&
    receipt.lastSequence === cursor.lastAcknowledgedSequence &&
    receipt.boardRevision === boardRevision,
  );
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
}

function withoutExpectedRevision(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutExpectedRevision);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "expectedRevision")
      .map(([key, item]) => [key, withoutExpectedRevision(item)]),
  );
}
