import type { PitchBookingPaymentMethod } from "@hooma/contracts/pitch";

export interface PitchBookingAttemptInput {
  readonly userId: string | null;
  readonly placeId: string;
  readonly resourceId: string;
  readonly startsAt: string;
  readonly durationMinutes: number;
  readonly paymentMethod: PitchBookingPaymentMethod | null;
}

export interface PitchBookingAttemptStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getPitchBookingAttemptStorage(): PitchBookingAttemptStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function storageKey(input: PitchBookingAttemptInput): string {
  return `hooma:pitch:booking-attempt:v2:${encodeURIComponent(JSON.stringify(input))}`;
}

const bookingAttemptKeyPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validAttemptKey(value: string | undefined | null): value is string {
  return typeof value === "string" && bookingAttemptKeyPattern.test(value);
}

export function getOrCreatePitchBookingAttemptKey(
  input: PitchBookingAttemptInput,
  storage: PitchBookingAttemptStorage | null,
  fallback: Map<string, string>,
): string {
  const key = storageKey(input);
  const volatileExisting = fallback.get(key);
  if (validAttemptKey(volatileExisting)) return volatileExisting;
  fallback.delete(key);
  if (storage) {
    try {
      const existing = storage.getItem(key);
      if (validAttemptKey(existing)) {
        fallback.set(key, existing);
        return existing;
      }
      if (existing !== null) storage.removeItem(key);
    } catch {
      const existing = fallback.get(key);
      if (existing) return existing;
    }
  }

  const attemptKey = crypto.randomUUID();
  fallback.set(key, attemptKey);
  if (storage) {
    try {
      storage.setItem(key, attemptKey);
    } catch {
      // The component-local cache keeps retries stable when session storage is blocked.
    }
  }
  return attemptKey;
}

export function clearPitchBookingAttemptKey(
  input: PitchBookingAttemptInput,
  storage: PitchBookingAttemptStorage | null,
  fallback: Map<string, string>,
): void {
  const key = storageKey(input);
  fallback.delete(key);
  if (storage) {
    try {
      storage.removeItem(key);
    } catch {
      // An inaccessible session store has no persisted entry to clear.
    }
  }
}
