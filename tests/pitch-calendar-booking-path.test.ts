import assert from "node:assert/strict";
import test from "node:test";
import type { PitchPublicCalendarTimedSlot } from "@hooma/contracts/pitch";
import { pitchCalendarBookingPath } from "../packages/frontend/src/pitch/pitch-calendar-booking-path.js";

test("customer calendar reserves through the existing place, date and field search context", () => {
  const slot: Extract<PitchPublicCalendarTimedSlot, { status: "AVAILABLE" }> = {
    status: "AVAILABLE",
    startsAt: "2032-03-01T09:00:00.000Z",
    endsAt: "2032-03-01T10:00:00.000Z",
    localStart: "10:00",
    localEnd: "11:00",
    durationMinutes: 60,
    hourlyRateMinor: 3500,
    slotPriceMinor: 3500,
    currency: "TND",
  };
  const url = new URL(
    pitchCalendarBookingPath("pitch-a", "2032-03-01", "field/one", slot),
    "https://hooma.test",
  );
  assert.equal(url.pathname, "/pitch");
  assert.equal(url.searchParams.get("placeId"), "pitch-a");
  assert.equal(url.searchParams.get("date"), "2032-03-01");
  assert.equal(url.searchParams.get("bookResource"), "field/one");
  assert.equal(url.searchParams.get("bookStartsAt"), slot.startsAt);
  assert.equal(url.searchParams.get("fromTime"), "10:00");
  assert.equal(url.searchParams.get("toTime"), "11:00");
  assert.equal(url.searchParams.has("confirmed"), false);
  assert.equal(url.searchParams.has("paymentMethod"), false);
});
