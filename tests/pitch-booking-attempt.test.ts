import assert from "node:assert/strict";
import test from "node:test";
import {
  clearPitchBookingAttemptKey,
  getPitchBookingAttemptStorage,
  getOrCreatePitchBookingAttemptKey,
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
  placeId: "place-1",
  resourceId: "field-1",
  startsAt: "2030-03-04T09:00:00.000Z",
  durationMinutes: 60,
  paymentMethod: "CASH",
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
