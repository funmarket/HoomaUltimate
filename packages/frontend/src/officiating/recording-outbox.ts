import type {
  OfficiatingAddedTime,
  OfficiatingDeviceSession,
  OfficiatingDeviceReceipt,
  OfficiatingEvent,
  OfficiatingPeriod,
  OfficiatingStoppage,
} from "@hooma/contracts/officiating";

export type RecordedCommand =
  | { readonly kind: "PERIOD"; readonly payload: OfficiatingPeriod }
  | { readonly kind: "STOPPAGE"; readonly payload: OfficiatingStoppage }
  | { readonly kind: "ADDED_TIME"; readonly payload: OfficiatingAddedTime }
  | { readonly kind: "EVENT"; readonly payload: OfficiatingEvent };

/** Local refusal metadata, separate from the immutable queued command. */
export interface RecordingBlock {
  readonly epoch: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly payloadDigest: string;
  readonly status: number;
  readonly code?: string;
  /** A proven legacy digest was retried canonically and refused again. */
  readonly legacyDigestRecoveryAttempted?: true;
}

export class RecordingBlockedError extends Error {
  constructor(readonly block: RecordingBlock) {
    super(
      `Recording #${block.sequence} was refused (HTTP ${block.status}). This and later commands remain saved. Synchronization and sealing are blocked pending authorized resolution.`,
    );
    this.name = "RecordingBlockedError";
  }
}

export interface StoredRecordingSession {
  readonly key: string;
  readonly accountId: string;
  readonly matchId: string;
  readonly deviceId: string;
  readonly session: ClientRecordingSession;
  readonly recoveryPrivateKey?: CryptoKey | null;
  readonly lastSequence: number;
  readonly frozen: boolean;
  readonly closing: boolean;
  readonly blocked?: RecordingBlock;
  readonly closureReceipt?: NonNullable<OfficiatingDeviceReceipt["closureReceipt"]>;
}

export interface ClientRecordingSession {
  readonly epoch: string;
  readonly credentialCiphertext?: string;
  /** Present only on sessions saved by the pre-recovery client. */
  readonly token?: string;
  readonly serverClockAnchor: string;
  /** Offset from the device wall clock to this recording's negotiated timeline. */
  readonly clockAdjustmentMs?: number;
  readonly acknowledgedSequence: number;
}

export interface PendingRecordingPreparation {
  readonly key: string;
  readonly accountId: string;
  readonly matchId: string;
  readonly deviceId: string;
  readonly clientClockAnchor: string;
  readonly recoveryPublicKey: string;
  readonly recoveryPrivateKey: CryptoKey;
}

export interface StoredRecordedCommand {
  readonly id: string;
  readonly sessionKey: string;
  readonly epoch: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly payloadDigest: string;
  readonly recordedAt: string;
  /** Original device observation retained separately from the timestamp on the negotiated timeline. */
  readonly deviceRecordedAt?: string;
  readonly command: RecordedCommand;
}

const DB_NAME = "hooma-referee-recording";
const DB_VERSION = 2;

function scopeKey(accountId: string, matchId: string): string {
  return `${encodeURIComponent(accountId)}:${encodeURIComponent(matchId)}`;
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined")
    return Promise.reject(new Error("Durable recording is unavailable"));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("sessions"))
        db.createObjectStore("sessions", { keyPath: "key" });
      if (!db.objectStoreNames.contains("commands")) {
        const commands = db.createObjectStore("commands", { keyPath: "id" });
        commands.createIndex("sessionKey", "sessionKey", { unique: false });
      }
      if (!db.objectStoreNames.contains("preparations"))
        db.createObjectStore("preparations", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to open the referee outbox"));
    request.onblocked = () =>
      reject(new Error("Close another HOOMA tab to upgrade referee recording storage"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("The referee outbox transaction was aborted"));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("The referee outbox transaction failed"));
  });
}

export async function readRecordingSession(
  accountId: string,
  matchId: string,
): Promise<StoredRecordingSession | null> {
  const db = await openDb();
  try {
    const tx = db.transaction("sessions", "readonly");
    const result = await requestResult<StoredRecordingSession | undefined>(
      tx.objectStore("sessions").get(scopeKey(accountId, matchId)),
    );
    await transactionDone(tx);
    return result ?? null;
  } finally {
    db.close();
  }
}

export async function saveRecordingSession(
  accountId: string,
  matchId: string,
  deviceId: string,
  session: ClientRecordingSession,
  recoveryPrivateKey: CryptoKey,
): Promise<StoredRecordingSession> {
  const key = scopeKey(accountId, matchId);
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "preparations", "commands"], "readwrite");
    const sessionStore = tx.objectStore("sessions");
    const prior = await requestResult<StoredRecordingSession | undefined>(sessionStore.get(key));
    if (prior?.blocked) {
      await transactionDone(tx);
      throw new RecordingBlockedError(prior.blocked);
    }
    // A delayed prepare response for the same epoch cannot reopen a recording that another tab closed.
    if (prior?.session.epoch === session.epoch && (prior.frozen || prior.closing)) {
      await transactionDone(tx);
      return prior;
    }
    if (prior?.session.epoch !== session.epoch) {
      const pending = await requestResult<StoredRecordedCommand[]>(
        tx.objectStore("commands").index("sessionKey").getAll(key),
      );
      if (pending.length) {
        await transactionDone(tx);
        throw new Error("An earlier recording still has pending commands; no new epoch was saved");
      }
    }
    const stored: StoredRecordingSession = {
      key,
      accountId,
      matchId,
      deviceId,
      // A delayed response for this epoch must not change the mapping beneath already queued rows.
      session: prior?.session.epoch === session.epoch ? prior.session : session,
      recoveryPrivateKey,
      lastSequence:
        prior?.session.epoch === session.epoch ? prior.lastSequence : session.acknowledgedSequence,
      frozen: false,
      closing: false,
    };
    sessionStore.put(stored);
    tx.objectStore("preparations").delete(key);
    await transactionDone(tx);
    return stored;
  } finally {
    db.close();
  }
}

/** Persist a device identity and non-exportable private key before making the prepare request. */
export async function pendingRecordingPreparation(
  accountId: string,
  matchId: string,
): Promise<PendingRecordingPreparation> {
  const key = scopeKey(accountId, matchId);
  const db = await openDb();
  try {
    const read = db.transaction("preparations", "readonly");
    const existing = await requestResult<PendingRecordingPreparation | undefined>(
      read.objectStore("preparations").get(key),
    );
    await transactionDone(read);
    if (existing) return existing;

    const pair = (await crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      false,
      ["encrypt", "decrypt"],
    )) as CryptoKeyPair;
    const publicBytes = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
    const candidate: PendingRecordingPreparation = {
      key,
      accountId,
      matchId,
      deviceId: crypto.randomUUID(),
      clientClockAnchor: new Date().toISOString(),
      recoveryPublicKey: bytesToBase64Url(publicBytes),
      recoveryPrivateKey: pair.privateKey,
    };
    const write = db.transaction("preparations", "readwrite");
    const store = write.objectStore("preparations");
    const raced = await requestResult<PendingRecordingPreparation | undefined>(store.get(key));
    if (raced) {
      await transactionDone(write);
      return raced;
    }
    store.add(candidate);
    await transactionDone(write);
    return candidate;
  } finally {
    db.close();
  }
}

export async function markRecordingClosing(
  accountId: string,
  matchId: string,
  epoch: string,
): Promise<boolean> {
  const db = await openDb();
  try {
    const tx = db.transaction("sessions", "readwrite");
    const store = tx.objectStore("sessions");
    const key = scopeKey(accountId, matchId);
    const prior = await requestResult<StoredRecordingSession | undefined>(store.get(key));
    if (!prior || prior.session.epoch !== epoch || prior.frozen || prior.blocked) {
      await transactionDone(tx);
      return false;
    }
    store.put({ ...prior, closing: true });
    await transactionDone(tx);
    return true;
  } finally {
    db.close();
  }
}

export async function clearRecordingClosing(
  accountId: string,
  matchId: string,
  epoch: string,
): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction("sessions", "readwrite");
    const store = tx.objectStore("sessions");
    const key = scopeKey(accountId, matchId);
    const prior = await requestResult<StoredRecordingSession | undefined>(store.get(key));
    if (prior?.session.epoch === epoch && !prior.frozen) store.put({ ...prior, closing: false });
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

/** Allocates a sequence and persists the command in one IndexedDB transaction before any network request. */
export async function enqueueRecordedCommand(
  accountId: string,
  matchId: string,
  command: RecordedCommand,
  recordedAt = new Date(),
): Promise<StoredRecordedCommand> {
  const digest = await payloadDigest(command);
  const key = scopeKey(accountId, matchId);
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const sessions = tx.objectStore("sessions");
    const prior = await requestResult<StoredRecordingSession | undefined>(sessions.get(key));
    if (prior?.blocked) {
      await transactionDone(tx);
      throw new Error("Synchronization is blocked; this new command was not recorded.");
    }
    if (!prior || prior.frozen || prior.closing) {
      tx.abort();
      throw new Error("The original referee recording is not open on this account and device");
    }
    // Reusing a sporting command key must not allocate a second recording sequence.
    const commandKey = "commandKey" in command.payload ? command.payload.commandKey : undefined;
    if (typeof commandKey === "string") {
      const pending = await requestResult<StoredRecordedCommand[]>(
        tx.objectStore("commands").index("sessionKey").getAll(key),
      );
      const existing = pending.find(
        (row) =>
          row.epoch === prior.session.epoch &&
          "commandKey" in row.command.payload &&
          row.command.payload.commandKey === commandKey,
      );
      if (existing) {
        await transactionDone(tx);
        // The old digest may include undefined fields, but the original payload must still match.
        if ((await payloadDigest(existing.command)) !== digest)
          throw new Error("A different recorded command already uses this sporting command key");
        return existing;
      }
    }
    const sequence = prior.lastSequence + 1;
    const row: StoredRecordedCommand = {
      id: `${key}:${prior.session.epoch}:${sequence}`,
      sessionKey: key,
      epoch: prior.session.epoch,
      sequence,
      idempotencyKey: crypto.randomUUID(),
      payloadDigest: digest,
      recordedAt: new Date(
        recordedAt.getTime() + (prior.session.clockAdjustmentMs ?? 0),
      ).toISOString(),
      ...(prior.session.clockAdjustmentMs !== undefined && {
        deviceRecordedAt: recordedAt.toISOString(),
      }),
      command,
    };
    sessions.put({ ...prior, lastSequence: sequence });
    tx.objectStore("commands").add(row);
    await transactionDone(tx);
    return row;
  } finally {
    db.close();
  }
}

export async function pendingRecordedCommands(
  accountId: string,
  matchId: string,
): Promise<StoredRecordedCommand[]> {
  const db = await openDb();
  try {
    const tx = db.transaction("commands", "readonly");
    const rows = await requestResult<StoredRecordedCommand[]>(
      tx.objectStore("commands").index("sessionKey").getAll(scopeKey(accountId, matchId)),
    );
    await transactionDone(tx);
    return rows.sort((a, b) => a.sequence - b.sequence);
  } finally {
    db.close();
  }
}

/** Persist the first refusal without changing any command record or its sequence. */
export async function blockRecordedCommand(
  row: StoredRecordedCommand,
  status: number,
  code?: string,
  legacyDigestRecoveryAttempted = false,
): Promise<RecordingBlock> {
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const sessions = tx.objectStore("sessions");
    const prior = await requestResult<StoredRecordingSession | undefined>(
      sessions.get(row.sessionKey),
    );
    if (!prior || prior.session.epoch !== row.epoch || prior.frozen) {
      await transactionDone(tx);
      throw new Error("The original recording changed before its refusal could be saved");
    }
    if (prior.blocked) {
      await transactionDone(tx);
      return prior.blocked;
    }
    const block: RecordingBlock = {
      epoch: row.epoch,
      sequence: row.sequence,
      idempotencyKey: row.idempotencyKey,
      payloadDigest: row.payloadDigest,
      status,
      ...(code === undefined ? {} : { code }),
      ...(legacyDigestRecoveryAttempted ? { legacyDigestRecoveryAttempted: true as const } : {}),
    };
    sessions.put({ ...prior, blocked: block });
    await transactionDone(tx);
    return block;
  } finally {
    db.close();
  }
}

function isKickoffCommand(command: RecordedCommand): boolean {
  return command.kind === "PERIOD" && command.payload.command === "KICKOFF";
}

/**
 * Drop a Kick off the server refused for a business reason (it throws before committing, so the
 * sequence was never accepted) and give its sequence back. Only the final queued Kick off can be
 * discarded, never an identity/digest conflict, so earlier recorded evidence is never reordered.
 * Pass `row` for an in-flight refusal, or omit it to discard the Kick off a persisted block names.
 */
export async function discardRefusedKickoff(
  accountId: string,
  matchId: string,
  row?: StoredRecordedCommand,
): Promise<boolean> {
  const key = scopeKey(accountId, matchId);
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const sessions = tx.objectStore("sessions");
    const prior = await requestResult<StoredRecordingSession | undefined>(sessions.get(key));
    const queued = prior
      ? await requestResult<StoredRecordedCommand[]>(
          tx.objectStore("commands").index("sessionKey").getAll(key),
        )
      : [];
    const block = prior?.blocked;
    const target = block
      ? queued.find(
          (r) =>
            r.epoch === block.epoch &&
            r.sequence === block.sequence &&
            r.idempotencyKey === block.idempotencyKey,
        )
      : row && queued.find((r) => r.id === row.id);
    const ok =
      !!prior &&
      !prior.frozen &&
      !!target &&
      target.epoch === prior.session.epoch &&
      isKickoffCommand(target.command) &&
      target.sequence === prior.lastSequence &&
      queued.every((r) => r.sequence <= target.sequence) &&
      (!block || (block.status === 409 && block.code !== "OFFICIATING_DEVICE_CONFLICT"));
    if (!ok || !prior || !target) {
      await transactionDone(tx);
      return false;
    }
    tx.objectStore("commands").delete(target.id);
    sessions.put({ ...prior, lastSequence: target.sequence - 1, blocked: undefined });
    await transactionDone(tx);
    return true;
  } finally {
    db.close();
  }
}

export async function removeRecordedCommand(row: StoredRecordedCommand): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const prior = await requestResult<StoredRecordingSession | undefined>(
      tx.objectStore("sessions").get(row.sessionKey),
    );
    if (prior?.blocked) {
      await transactionDone(tx);
      throw new RecordingBlockedError(prior.blocked);
    }
    tx.objectStore("commands").delete(row.id);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function freezeRecordingSession(
  accountId: string,
  matchId: string,
  receipt: NonNullable<OfficiatingDeviceReceipt["closureReceipt"]>,
): Promise<boolean> {
  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const store = tx.objectStore("sessions");
    const key = scopeKey(accountId, matchId);
    const prior = await requestResult<StoredRecordingSession | undefined>(store.get(key));
    const pending = await requestResult<StoredRecordedCommand[]>(
      tx.objectStore("commands").index("sessionKey").getAll(key),
    );
    if (
      prior &&
      prior.session.epoch === receipt.epoch &&
      prior.lastSequence === receipt.lastSequence &&
      !prior.blocked &&
      pending.length === 0 &&
      (prior.closing || prior.frozen)
    ) {
      store.put({
        ...prior,
        frozen: true,
        closing: false,
        closureReceipt: receipt,
        recoveryPrivateKey: null,
        session: { ...prior.session, credentialCiphertext: "", token: undefined },
      });
      await transactionDone(tx);
      return true;
    }
    await transactionDone(tx);
    return false;
  } finally {
    db.close();
  }
}

export async function decryptPreparedCredential(
  privateKey: CryptoKey,
  session: OfficiatingDeviceSession,
): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    base64UrlToArrayBuffer(session.credentialCiphertext),
  );
  const token = [...new Uint8Array(plaintext)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid recovered recording credential");
  return token;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlToArrayBuffer(value: string): ArrayBuffer {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

export async function payloadDigest(value: unknown): Promise<string> {
  return hashCanonical(withoutExpectedRevision(value));
}

/**
 * The previous client hashed undefined object fields as null, but JSON omitted them.
 * Recover only a provable legacy digest from the original structured-cloned payload.
 * Never alter the stored command, timestamp, sequence, key or original digest.
 * The deterministic wire digest also matches any receipt produced by an earlier
 * successful recovery whose response was lost.
 */
export async function replayPayloadDigest(row: StoredRecordedCommand): Promise<string> {
  const canonical = await payloadDigest(row.command);
  if (canonical === row.payloadDigest) return canonical;
  const legacy = await hashCanonical(withoutExpectedRevision(row.command, true));
  if (legacy !== row.payloadDigest)
    throw new Error("Stored recording integrity check failed; the original command was preserved");
  return canonical;
}

/**
 * Reconcile a persisted 409 from the pre-fix optional-field digest before classifying it as permanent.
 * The original row remains immutable. A caller removes it only after the server confirms its receipt,
 * or clears the local block after a deterministic digest refusal so canonical replay can proceed.
 */
export async function resolveLegacyDigestBlock(
  row: StoredRecordedCommand,
  block: RecordingBlock,
  removeCommand: boolean,
): Promise<boolean> {
  if (
    block.status !== 409 ||
    block.code !== "OFFICIATING_DEVICE_CONFLICT" ||
    block.epoch !== row.epoch ||
    block.sequence !== row.sequence ||
    block.idempotencyKey !== row.idempotencyKey ||
    block.payloadDigest !== row.payloadDigest ||
    block.legacyDigestRecoveryAttempted
  )
    return false;

  const canonical = await payloadDigest(row.command);
  const legacy = await hashCanonical(withoutExpectedRevision(row.command, true));
  if (canonical === row.payloadDigest || legacy !== row.payloadDigest) return false;

  const db = await openDb();
  try {
    const tx = db.transaction(["sessions", "commands"], "readwrite");
    const sessions = tx.objectStore("sessions");
    const session = await requestResult<StoredRecordingSession | undefined>(
      sessions.get(row.sessionKey),
    );
    const current = await requestResult<StoredRecordedCommand | undefined>(
      tx.objectStore("commands").get(row.id),
    );
    const savedBlock = session?.blocked;
    if (
      !session ||
      session.session.epoch !== row.epoch ||
      session.frozen ||
      !savedBlock ||
      savedBlock.epoch !== block.epoch ||
      savedBlock.sequence !== block.sequence ||
      savedBlock.idempotencyKey !== block.idempotencyKey ||
      savedBlock.payloadDigest !== block.payloadDigest ||
      savedBlock.status !== block.status ||
      savedBlock.code !== block.code ||
      savedBlock.legacyDigestRecoveryAttempted !== block.legacyDigestRecoveryAttempted ||
      !current ||
      current.epoch !== row.epoch ||
      current.sequence !== row.sequence ||
      current.idempotencyKey !== row.idempotencyKey ||
      current.payloadDigest !== row.payloadDigest ||
      stableJson(current.command) !== stableJson(row.command) ||
      stableJson(withoutExpectedRevision(current.command)) !==
        stableJson(withoutExpectedRevision(row.command))
    ) {
      await transactionDone(tx);
      return false;
    }

    sessions.put({ ...session, blocked: undefined });
    if (removeCommand) tx.objectStore("commands").delete(row.id);
    await transactionDone(tx);
    return true;
  } finally {
    db.close();
  }
}

async function hashCanonical(value: unknown): Promise<string> {
  const canonical = stableJson(value);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function withoutExpectedRevision(value: unknown, legacy = false): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutExpectedRevision(item, legacy));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key, item]) => key !== "expectedRevision" && (legacy || item !== undefined))
      .map(([key, item]) => [key, withoutExpectedRevision(item, legacy)]),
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

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The referee outbox request failed"));
  });
}
