import type {
  OfficiatingAddedTime,
  OfficiatingDeviceSession,
  OfficiatingEvent,
  OfficiatingPeriod,
  OfficiatingStoppage,
} from "@hooma/contracts/officiating";

export type RecordedCommand =
  | { readonly kind: "PERIOD"; readonly payload: OfficiatingPeriod }
  | { readonly kind: "STOPPAGE"; readonly payload: OfficiatingStoppage }
  | { readonly kind: "ADDED_TIME"; readonly payload: OfficiatingAddedTime }
  | { readonly kind: "EVENT"; readonly payload: OfficiatingEvent };

export interface StoredRecordingSession {
  readonly key: string;
  readonly accountId: string;
  readonly matchId: string;
  readonly session: OfficiatingDeviceSession;
  readonly lastSequence: number;
  readonly frozen: boolean;
}

export interface StoredRecordedCommand {
  readonly id: string;
  readonly sessionKey: string;
  readonly epoch: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly payloadDigest: string;
  readonly recordedAt: string;
  readonly command: RecordedCommand;
}

const DB_NAME = "hooma-referee-recording";
const DB_VERSION = 1;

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
  session: OfficiatingDeviceSession,
): Promise<StoredRecordingSession> {
  const key = scopeKey(accountId, matchId);
  const db = await openDb();
  try {
    const tx = db.transaction("sessions", "readwrite");
    const prior = await requestResult<StoredRecordingSession | undefined>(
      tx.objectStore("sessions").get(key),
    );
    const stored: StoredRecordingSession = {
      key,
      accountId,
      matchId,
      session,
      lastSequence:
        prior?.session.epoch === session.epoch ? prior.lastSequence : session.acknowledgedSequence,
      frozen: false,
    };
    tx.objectStore("sessions").put(stored);
    await transactionDone(tx);
    return stored;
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
    if (!prior || prior.frozen) {
      tx.abort();
      throw new Error("The original referee recording is not open on this account and device");
    }
    const sequence = prior.lastSequence + 1;
    const row: StoredRecordedCommand = {
      id: `${key}:${prior.session.epoch}:${sequence}`,
      sessionKey: key,
      epoch: prior.session.epoch,
      sequence,
      idempotencyKey: crypto.randomUUID(),
      payloadDigest: digest,
      recordedAt: recordedAt.toISOString(),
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

export async function removeRecordedCommand(row: StoredRecordedCommand): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction("commands", "readwrite");
    tx.objectStore("commands").delete(row.id);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function freezeRecordingSession(accountId: string, matchId: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction("sessions", "readwrite");
    const store = tx.objectStore("sessions");
    const key = scopeKey(accountId, matchId);
    const prior = await requestResult<StoredRecordingSession | undefined>(store.get(key));
    if (prior)
      store.put({
        ...prior,
        frozen: true,
        session: { ...prior.session, token: "" },
      });
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function payloadDigest(value: unknown): Promise<string> {
  const canonical = stableJson(withoutExpectedRevision(value));
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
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
