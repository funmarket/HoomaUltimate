import assert from "node:assert/strict";
import test from "node:test";
import { pitchSharedBookingSchema } from "@hooma/contracts/pitch";
import {
  canCreatePitchBookingShare,
  canJoinFromPitchShare,
  pitchShareState,
} from "@hooma/domain/pitch";

const future = new Date("2030-01-02T10:00:00Z");
const now = new Date("2030-01-01T10:00:00Z");

test("a shared reservation exposes its live state and offers Join only when confirmed and upcoming", () => {
  const pending = { status: "ACTIVE", confirmedAt: null, startsAt: future } as const;
  const confirmed = { ...pending, confirmedAt: now } as const;
  assert.equal(pitchShareState(pending), "AWAITING_CONFIRMATION");
  assert.equal(canJoinFromPitchShare(pending, now), false);
  assert.equal(pitchShareState(confirmed), "CONFIRMED");
  assert.equal(canJoinFromPitchShare(confirmed, now), true);
  assert.equal(canJoinFromPitchShare(confirmed, new Date("2030-01-02T10:00:00Z")), false);
  assert.equal(pitchShareState({ ...confirmed, status: "CANCELLED" }), "CANCELLED");
  assert.equal(canJoinFromPitchShare({ ...confirmed, status: "CANCELLED" }, now), false);
  assert.equal(pitchShareState({ ...confirmed, status: "COMPLETED" }), "COMPLETED");
});

test("only the booker of a live reservation may share it", () => {
  const live = { status: "ACTIVE", bookedByUserId: "u1" } as const;
  assert.equal(canCreatePitchBookingShare(live, "u1"), true);
  assert.equal(canCreatePitchBookingShare(live, "u2"), false);
  assert.equal(canCreatePitchBookingShare({ ...live, status: "CANCELLED" }, "u1"), false);
});

test("the shared projection is strict and carries no private booking fields", () => {
  const safe = {
    state: "CONFIRMED",
    canJoin: true,
    startsAt: "2030-01-02T10:00:00.000Z",
    endsAt: "2030-01-02T11:00:00.000Z",
    timeZone: "Africa/Tunis",
    placeId: "place-1",
    placeName: "North Pitch",
    city: "Tunis",
    fieldName: "Field 1",
    format: "FIVE_V_FIVE",
    playEventId: null,
  };
  assert.ok(pitchSharedBookingSchema.safeParse(safe).success);
  for (const key of ["callbackPhone", "quotedPriceMinor", "paymentStatus", "bookingId", "customer"])
    assert.equal(pitchSharedBookingSchema.safeParse({ ...safe, [key]: "x" }).success, false);
});
