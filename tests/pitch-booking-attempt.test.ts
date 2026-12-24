import assert from "node:assert/strict";
import test from "node:test";
import {
  clearPitchBookingAttemptKey,
  forgetPitchBookingRecoveryAttempt,
  getPitchBookingRecoveryAttempts,
  getPitchBookingAttemptStorage,
  getOrCreatePitchBookingAttemptKey,
  rememberPitchBookingRecoveryAttempt,
  type PitchBookingAttemptInput,
} from "../packages/frontend/src/pitch/pitch-booking-attempt.js";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const attempt: PitchBookingAttemptInput = {
  userId: "user-1",
  placeId: "place-1",
  resourceId: "field-1",
  startsAt: "2030-03-04T09:00:00.000Z",
  durationMinutes: 60,
  paymentMethod: "CASH",
  callbackPhone: "+21620123456",
};

test("uncertain retries reuse the logical Pitch booking key; changed input starts a new attempt", () => {
  const storage = memoryStorage();
  const fallback = new Map<string, string>();
  const first = getOrCreatePitchBookingAttemptKey(attempt, storage, fallback);
  assert.equal(getOrCreatePitchBookingAttemptKey(attempt, storage, fallback), first);
  const changed = getOrCreatePitchBookingAttemptKey(
    { ...attempt, paymentMethod: "PAY_BY_PHONE" },
    storage,
    fallback,
  );
  assert.notEqual(changed, first);
  clearPitchBookingAttemptKey(attempt, storage, fallback);
  assert.notEqual(getOrCreatePitchBookingAttemptKey(attempt, storage, fallback), first);
});

test("a lost response can reuse the account-scoped attempt key after reload and search refresh", () => {
  const storage = memoryStorage();
  const firstPageKey = getOrCreatePitchBookingAttemptKey(attempt, storage, new Map());
  // The server may have committed before the client lost its response; no success cleanup ran.
  const returnedAfterAuthAndRefresh = getOrCreatePitchBookingAttemptKey(
    attempt,
    storage,
    new Map(),
  );
  assert.equal(returnedAfterAuthAndRefresh, firstPageKey);
});

test("pending recovery attempts survive reload and remain scoped to their authenticated account", () => {
  const storage = memoryStorage();
  const recovery = {
    input: { ...attempt, userId: attempt.userId! },
    idempotencyKey: "b4493e8f-b809-4fca-9648-8f571a150f39",
  };
  assert.deepEqual(rememberPitchBookingRecoveryAttempt(recovery, storage), [recovery]);
  assert.deepEqual(getPitchBookingRecoveryAttempts("user-1", storage), [recovery]);
  assert.deepEqual(getPitchBookingRecoveryAttempts("user-2", storage), []);
  assert.deepEqual(forgetPitchBookingRecoveryAttempt(recovery, storage), []);
  assert.deepEqual(getPitchBookingRecoveryAttempts("user-1", storage), []);
});

test("recovery storage rejects malformed accepted quote currency and incomplete quote pairs", () => {
  const storage = memoryStorage();
  const recoveryKey = "hooma:pitch:booking-recovery:v1:user-1";
  const idempotencyKey = "b4493e8f-b809-4fca-9648-8f571a150f39";
  storage.setItem(
    recoveryKey,
    JSON.stringify([
      {
        input: { ...attempt, userId: "user-1", expectedAmountMinor: 100, expectedCurrency: "GBP" },
        idempotencyKey,
      },
      {
        input: { ...attempt, userId: "user-1", expectedAmountMinor: 100 },
        idempotencyKey: "e37ab6f1-c42c-4bd4-9f5d-5f4bd80ca3f6",
      },
    ]),
  );
  assert.deepEqual(getPitchBookingRecoveryAttempts("user-1", storage), []);
});

test("completing one in-memory recovery preserves other attempts when session storage is unavailable", () => {
  const completed = {
    input: { ...attempt, userId: attempt.userId! },
    idempotencyKey: "b4493e8f-b809-4fca-9648-8f571a150f39",
  };
  const pending = {
    input: {
      ...attempt,
      resourceId: "field-2",
      userId: attempt.userId!,
    },
    idempotencyKey: "e37ab6f1-c42c-4bd4-9f5d-5f4bd80ca3f6",
  };

  assert.deepEqual(forgetPitchBookingRecoveryAttempt(completed, null, [completed, pending]), [
    pending,
  ]);
});

test("Pitch booking attempt keys are isolated by authenticated account", () => {
  const storage = memoryStorage();
  const fallback = new Map<string, string>();
  const first = getOrCreatePitchBookingAttemptKey(attempt, storage, fallback);
  const second = getOrCreatePitchBookingAttemptKey(
    { ...attempt, userId: "user-2" },
    storage,
    fallback,
  );
  assert.notEqual(second, first);
  assert.equal(getOrCreatePitchBookingAttemptKey(attempt, storage, new Map()), first);
});

test("malformed stored Pitch attempt keys are discarded and replaced with a UUID", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  const seed = getOrCreatePitchBookingAttemptKey(attempt, storage, new Map());
  const key = [...values.keys()][0]!;
  values.set(key, "not-a-booking-key");
  const replacement = getOrCreatePitchBookingAttemptKey(attempt, storage, new Map());
  assert.notEqual(replacement, "not-a-booking-key");
  assert.match(
    replacement,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
  assert.notEqual(replacement, seed);
  assert.equal(values.get(key), replacement);
});

test("Pitch booking attempt keys remain reusable when session storage is unavailable", () => {
  const unavailableStorage = {
    getItem: () => {
      throw new Error("storage denied");
    },
    setItem: () => {
      throw new Error("storage denied");
    },
    removeItem: () => {
      throw new Error("storage denied");
    },
  };
  const fallback = new Map<string, string>();
  const first = getOrCreatePitchBookingAttemptKey(attempt, unavailableStorage, fallback);
  assert.equal(getOrCreatePitchBookingAttemptKey(attempt, unavailableStorage, fallback), first);
});

test("Pitch booking attempt storage getter is safe when browser storage access is blocked", () => {
  assert.equal(getPitchBookingAttemptStorage(), null);
});
