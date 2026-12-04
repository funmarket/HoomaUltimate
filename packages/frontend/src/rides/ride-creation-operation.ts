type StoredOperation = { readonly hash: string; readonly id: string };

const key = "hooma:ride:v2:pending-creation";
const volatile = new Map<string, string>();

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

async function fingerprint(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function rideCreationOperation(value: unknown): Promise<string> {
  const hash = await fingerprint(value);
  const inMemory = volatile.get(hash);
  if (inMemory) return inMemory;
  const store = storage();
  if (store) {
    try {
      const candidate = JSON.parse(store.getItem(key) ?? "null") as Partial<StoredOperation> | null;
      if (candidate?.hash === hash && typeof candidate.id === "string") {
        volatile.set(hash, candidate.id);
        return candidate.id;
      }
    } catch {
      // Replace malformed or inaccessible session state with this attempt.
    }
  }
  const id = crypto.randomUUID();
  volatile.set(hash, id);
  try {
    store?.setItem(key, JSON.stringify({ hash, id } satisfies StoredOperation));
  } catch {
    // The current submit still has a stable in-memory operation identity.
  }
  return id;
}

export function clearRideCreationOperation(id: string): void {
  for (const [hash, operationId] of volatile) {
    if (operationId === id) volatile.delete(hash);
  }
  const store = storage();
  if (!store) return;
  try {
    const candidate = JSON.parse(store.getItem(key) ?? "null") as Partial<StoredOperation> | null;
    if (candidate?.id === id) store.removeItem(key);
  } catch {
    store.removeItem(key);
  }
}
