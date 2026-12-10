import assert from "node:assert/strict";
import test from "node:test";
import {
  PITCH_NO_SHOW_REPORT_DAYS,
  PITCH_UNCONFIRMED_HOLD_LIMIT,
  PITCH_YELLOW_CARD_DAYS,
  canCancelPitchBooking,
  canConfirmPitchBooking,
  canMarkPitchBookingNoShow,
  isPitchYellowCardActive,
  pitchBookingClosureAfterEnd,
  pitchYellowCardExpiry,
} from "@hooma/domain/pitch";

const startsAt = new Date("2026-12-10T18:00:00.000Z");
const endsAt = new Date("2026-12-10T19:00:00.000Z");
const base = { status: "ACTIVE", startsAt, endsAt, confirmedAt: null, noShowAt: null } as const;
const confirmed = { ...base, confirmedAt: new Date("2026-12-09T10:00:00.000Z") } as const;
const before = new Date("2026-12-10T12:00:00.000Z");
const during = new Date("2026-12-10T18:30:00.000Z");
const after = new Date("2026-12-10T19:00:00.000Z");

test("the owner confirms only an unconfirmed active reservation that has not ended", () => {
  assert.equal(canConfirmPitchBooking(base, before), true);
  assert.equal(canConfirmPitchBooking(base, during), true);
  assert.equal(canConfirmPitchBooking(base, after), false);
  assert.equal(canConfirmPitchBooking(confirmed, before), false);
  assert.equal(canConfirmPitchBooking({ ...base, status: "CANCELLED" }, before), false);
});

test("the customer cancels until start; the owner cancels until the game ends", () => {
  assert.equal(canCancelPitchBooking(base, "CUSTOMER", before), true);
  assert.equal(canCancelPitchBooking(confirmed, "CUSTOMER", before), true);
  assert.equal(canCancelPitchBooking(base, "CUSTOMER", startsAt), false);
  assert.equal(canCancelPitchBooking(base, "OWNER", during), true);
  assert.equal(canCancelPitchBooking(base, "OWNER", after), false);
  assert.equal(canCancelPitchBooking({ ...base, status: "COMPLETED" }, "OWNER", before), false);
});

test("a no-show is recorded once, only on a confirmed reservation after it ends", () => {
  assert.equal(canMarkPitchBookingNoShow(confirmed, during), false);
  assert.equal(canMarkPitchBookingNoShow(confirmed, after), true);
  assert.equal(canMarkPitchBookingNoShow(base, after), false);
  assert.equal(canMarkPitchBookingNoShow({ ...confirmed, noShowAt: after }, after), false);
  const completed = { ...confirmed, status: "COMPLETED" } as const;
  assert.equal(
    canMarkPitchBookingNoShow(completed, after),
    true,
    "the worker completes a confirmed game at its end; the owner can still report a no-show",
  );
  assert.equal(canMarkPitchBookingNoShow({ ...base, status: "CANCELLED" }, after), false);
  const lastDay = new Date(endsAt.getTime() + PITCH_NO_SHOW_REPORT_DAYS * 24 * 60 * 60 * 1000);
  assert.equal(canMarkPitchBookingNoShow(completed, new Date(lastDay.getTime() - 1)), true);
  assert.equal(canMarkPitchBookingNoShow(completed, lastDay), false, "the report window closes");
});

test("after the game ends a confirmed reservation completes and an unconfirmed one closes", () => {
  assert.equal(pitchBookingClosureAfterEnd(confirmed, during), null);
  assert.deepEqual(pitchBookingClosureAfterEnd(confirmed, after), { status: "COMPLETED" });
  assert.deepEqual(pitchBookingClosureAfterEnd(base, after), {
    status: "CANCELLED",
    cancelReason: "VENUE_NEVER_CONFIRMED",
  });
  assert.equal(pitchBookingClosureAfterEnd({ ...base, status: "CANCELLED" }, after), null);
});

test("a yellow card lasts exactly four weeks and the unconfirmed hold limit is three", () => {
  const issuedAt = new Date("2026-12-01T09:00:00.000Z");
  const expiry = pitchYellowCardExpiry(issuedAt);
  assert.equal(PITCH_YELLOW_CARD_DAYS, 28);
  assert.equal(expiry.toISOString(), "2026-12-29T09:00:00.000Z");
  assert.equal(isPitchYellowCardActive(expiry, new Date(expiry.getTime() - 1)), true);
  assert.equal(isPitchYellowCardActive(expiry, expiry), false);
  assert.equal(PITCH_UNCONFIRMED_HOLD_LIMIT, 3);
  assert.throws(() => pitchYellowCardExpiry(new Date(Number.NaN)), RangeError);
});
