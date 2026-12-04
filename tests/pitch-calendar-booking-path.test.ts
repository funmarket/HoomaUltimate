import assert from "node:assert/strict";
import test from "node:test";
import type { PitchPublicCalendarTimedSlot } from "@hooma/contracts/pitch";
import { parsePitchSearchFilters } from "../packages/frontend/src/pitch/pitch-search-state.js";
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
    pitchCalendarBookingPath("pitch-a", "2032-03-01", "field/one", slot, "Africa/Tunis"),
    "https://hooma.test",
  );
  assert.equal(url.pathname, "/pitch");
  assert.equal(url.searchParams.get("placeId"), "pitch-a");
  assert.equal(url.searchParams.get("date"), "2032-03-01");
  assert.equal(url.searchParams.get("bookResource"), "field/one");
  assert.equal(url.searchParams.get("bookStartsAt"), slot.startsAt);
  assert.equal(url.searchParams.get("bookEndsAt"), slot.endsAt);
  assert.equal(url.searchParams.get("bookDurationMinutes"), String(slot.durationMinutes));
  assert.equal(url.searchParams.get("bookTimeZone"), "Africa/Tunis");
  assert.equal(url.searchParams.get("fromTime"), "10:00");
  assert.equal(url.searchParams.get("toTime"), "11:00");
  assert.equal(url.searchParams.has("confirmed"), false);
  assert.equal(url.searchParams.has("paymentMethod"), false);
});

test("a slot ending at local midnight keeps its venue, date and exact booking selection", () => {
  const venueDate = "2032-03-01";
  const slot: Extract<PitchPublicCalendarTimedSlot, { status: "AVAILABLE" }> = {
    status: "AVAILABLE",
    startsAt: "2032-03-01T22:00:00.000Z",
    endsAt: "2032-03-01T23:00:00.000Z",
    localStart: "23:00",
    localEnd: "00:00",
    durationMinutes: 60,
    hourlyRateMinor: 3500,
    slotPriceMinor: 3500,
    currency: "TND",
  };
  const url = new URL(
    pitchCalendarBookingPath("cvenue2032", venueDate, "cfield2032", slot, "Africa/Tunis"),
    "https://hooma.test",
  );
  assert.deepEqual(parsePitchSearchFilters(url.search, "2032-02-01"), {
    date: venueDate,
    placeId: "cvenue2032",
    fromTime: "23:00",
    toTime: "24:00",
  });
  assert.equal(url.searchParams.get("bookResource"), "cfield2032");
  assert.equal(url.searchParams.get("bookStartsAt"), slot.startsAt);
  assert.equal(url.searchParams.get("bookEndsAt"), slot.endsAt);
  assert.equal(url.searchParams.get("bookDurationMinutes"), String(slot.durationMinutes));
  assert.equal(url.searchParams.get("bookTimeZone"), "Africa/Tunis");
});
