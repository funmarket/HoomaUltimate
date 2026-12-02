import assert from "node:assert/strict";
import test from "node:test";
import {
  isPitchCashBookingExpired,
  pitchCashBookingDeadline,
  pitchCashBookingStartCutoff,
} from "@hooma/domain/pitch";

const hour = 60 * 60 * 1000;

test("Cash expires at the exact instant 24 elapsed hours before its start", () => {
  const startsAt = new Date("2026-12-03T12:00:00.000Z");
  const deadline = pitchCashBookingDeadline(startsAt);
  assert.equal(deadline.toISOString(), "2026-12-02T12:00:00.000Z");
  assert.equal(pitchCashBookingStartCutoff(deadline).toISOString(), startsAt.toISOString());
  assert.equal(isPitchCashBookingExpired("CASH", "UNPAID", "ACTIVE", startsAt, deadline), true);
  assert.equal(
    isPitchCashBookingExpired(
      "CASH",
      "UNPAID",
      "ACTIVE",
      startsAt,
      new Date(deadline.getTime() - 1),
    ),
    false,
  );
});

test("Cash expiry does not affect phone payments, paid bookings, or inactive bookings", () => {
  const startsAt = new Date("2026-12-03T12:00:00.000Z");
  const now = new Date(startsAt.getTime() - 24 * hour);
  assert.equal(isPitchCashBookingExpired("PAY_BY_PHONE", "UNPAID", "ACTIVE", startsAt, now), false);
  assert.equal(isPitchCashBookingExpired("CASH", "PAID", "ACTIVE", startsAt, now), false);
  assert.equal(isPitchCashBookingExpired("CASH", "UNPAID", "CANCELLED", startsAt, now), false);
});

test("Cash expiry policy rejects invalid instants", () => {
  assert.throws(
    () => isPitchCashBookingExpired("CASH", "UNPAID", "ACTIVE", new Date(Number.NaN), new Date()),
    RangeError,
  );
});
