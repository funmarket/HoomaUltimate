/**
 * Referee actions made while offline. Each one is a plain copy of the live request, kept in order on this device
 * and sent to the same live endpoint when the connection returns. Nothing here is a recording or an evidence chain.
 */
const DATABASE = "hooma-referee-queue";
const STORE = "actions";

export interface QueuedAction {
  /** Auto-increment key: its order is the order the referee made the actions. */
  seq?: number;
  owner: string;
  matchId: string;
  /** Path below the match's referee board, for example "/period". */
  path: string;
  body: unknown;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "seq", autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Queued actions for one account and match, oldest first. */
export async function queuedActions(owner: string, matchId: string): Promise<QueuedAction[]> {
  const all = await withStore<QueuedAction[]>("readonly", (store) => store.getAll());
  return all.filter((item) => item.owner === owner && item.matchId === matchId);
}

export async function queueAction(owner: string, matchId: string, path: string, body: unknown) {
  await withStore("readwrite", (store) => store.add({ owner, matchId, path, body }));
}

export async function removeQueuedAction(seq: number) {
  await withStore("readwrite", (store) => store.delete(seq));
}
