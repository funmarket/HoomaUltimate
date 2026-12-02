import assert from "node:assert/strict";
import test from "node:test";
import { resolvePitchCashBookingPolicy } from "../apps/api/src/modules/pitch/application/pitch-policy.js";

const hour = 60 * 60 * 1000;

test("Cash online booking is eligible at exactly 24 elapsed hours and sets the confirmation deadline", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const startsAt = new Date(now.getTime() + 24 * hour);
  assert.deepEqual(resolvePitchCashBookingPolicy(now, startsAt), {
    kind: "ONLINE_CASH",
    confirmationDeadlineAt: now,
  });
});

test("Cash selected inside 24 elapsed hours resolves to direct confirmation without a deadline", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const startsAt = new Date(now.getTime() + 23 * hour + 59 * 60 * 1000);
  assert.deepEqual(resolvePitchCashBookingPolicy(now, startsAt), {
    kind: "DIRECT_CONFIRMATION",
    confirmationDeadlineAt: null,
  });
});

test("Cash cutoff is elapsed time across a DST transition and has no country input", () => {
  assert.equal(resolvePitchCashBookingPolicy.length, 2);
  const now = new Date("2026-03-29T00:30:00.000Z");
  const startsAt = new Date("2026-03-30T00:30:00.000Z");
  assert.deepEqual(resolvePitchCashBookingPolicy(now, startsAt), {
    kind: "ONLINE_CASH",
    confirmationDeadlineAt: now,
  });
});

test("Cash policy rejects invalid dates instead of creating a permissive deadline", () => {
  assert.throws(
    () => resolvePitchCashBookingPolicy(new Date(Number.NaN), new Date("2026-12-02T12:00:00Z")),
    RangeError,
  );
});
