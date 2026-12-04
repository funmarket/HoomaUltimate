import {
  pitchBookingSessionExpectationSchema,
  type PitchBookingCreateInput,
  type PitchBookingPaymentMethod,
  type PitchRentalCurrency,
} from "@hooma/contracts/pitch";

export interface PitchBookingAttemptInput {
  readonly userId: string | null;
  readonly placeId: string;
  readonly resourceId: string;
  readonly startsAt: string;
  readonly durationMinutes: number;
  readonly paymentMethod: PitchBookingPaymentMethod | null;
  readonly expectedAmountMinor?: number;
  readonly expectedCurrency?: PitchRentalCurrency;
  readonly expectedSession?: PitchBookingCreateInput["expectedSession"];
}

export interface PitchBookingAttemptStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PitchBookingRecoveryAttempt {
  readonly input: PitchBookingAttemptInput & { readonly userId: string };
  readonly idempotencyKey: string;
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

function recoveryStorageKey(userId: string): string {
  return `hooma:pitch:booking-recovery:v1:${encodeURIComponent(userId)}`;
}

function isRecoveryAttempt(value: unknown, userId: string): value is PitchBookingRecoveryAttempt {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PitchBookingRecoveryAttempt>;
  const input = candidate.input;
  return Boolean(
    input &&
    input.userId === userId &&
    typeof input.placeId === "string" &&
    input.placeId.length > 0 &&
    typeof input.resourceId === "string" &&
    input.resourceId.length > 0 &&
    typeof input.startsAt === "string" &&
    Number.isFinite(Date.parse(input.startsAt)) &&
    Number.isInteger(input.durationMinutes) &&
    input.durationMinutes > 0 &&
    ((input.expectedAmountMinor === undefined && input.expectedCurrency === undefined) ||
      (Number.isInteger(input.expectedAmountMinor) &&
        input.expectedAmountMinor! >= 0 &&
        (input.expectedCurrency === "TND" ||
          input.expectedCurrency === "EUR" ||
          input.expectedCurrency === "USD"))) &&
    (input.expectedSession === undefined ||
      pitchBookingSessionExpectationSchema.safeParse(input.expectedSession).success) &&
    (input.paymentMethod === null ||
      input.paymentMethod === "CASH" ||
      input.paymentMethod === "PAY_BY_PHONE") &&
    validAttemptKey(candidate.idempotencyKey),
  );
}

export function getPitchBookingRecoveryAttempts(
  userId: string,
  storage: PitchBookingAttemptStorage | null,
): readonly PitchBookingRecoveryAttempt[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(recoveryStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PitchBookingRecoveryAttempt =>
      isRecoveryAttempt(item, userId),
    );
  } catch {
    return [];
  }
}

export function rememberPitchBookingRecoveryAttempt(
  attempt: PitchBookingRecoveryAttempt,
  storage: PitchBookingAttemptStorage | null,
): readonly PitchBookingRecoveryAttempt[] {
  if (!storage) return [];
  const attempts = getPitchBookingRecoveryAttempts(attempt.input.userId, storage).filter(
    (item) => item.idempotencyKey !== attempt.idempotencyKey,
  );
  const next = [...attempts, attempt];
  try {
    storage.setItem(recoveryStorageKey(attempt.input.userId), JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function forgetPitchBookingRecoveryAttempt(
  attempt: PitchBookingRecoveryAttempt,
  storage: PitchBookingAttemptStorage | null,
  inMemoryAttempts: readonly PitchBookingRecoveryAttempt[] = [],
): readonly PitchBookingRecoveryAttempt[] {
  if (!storage) {
    return inMemoryAttempts.filter(
      (item) =>
        item.idempotencyKey !== attempt.idempotencyKey ||
        item.input.userId !== attempt.input.userId,
    );
  }
  const attempts = getPitchBookingRecoveryAttempts(attempt.input.userId, storage).filter(
    (item) =>
      item.idempotencyKey !== attempt.idempotencyKey || item.input.userId !== attempt.input.userId,
  );
  try {
    if (attempts.length) {
      storage.setItem(recoveryStorageKey(attempt.input.userId), JSON.stringify(attempts));
    } else {
      storage.removeItem(recoveryStorageKey(attempt.input.userId));
    }
  } catch {
    return getPitchBookingRecoveryAttempts(attempt.input.userId, storage);
  }
  return attempts;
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
