import assert from "node:assert/strict";
import test from "node:test";
import { playEventPrefillFromSearch } from "../packages/frontend/src/events/play-event-prefill.js";

function localValue(instant: string): string {
  const date = new Date(instant);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

test("booking handoff prefill preserves the canonical Place, exact instants, and venue timezone", () => {
  const params = new URLSearchParams({
    type: "PLAY",
    bookingId: "booking-1",
    placeId: "place-1",
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:30:00.000Z",
    timezone: "Africa/Tunis",
  });
  const prefill = playEventPrefillFromSearch(params, false);

  assert.equal(prefill.pitchBookingId, "booking-1");
  assert.equal(prefill.placeId, "place-1");
  assert.equal(prefill.startsAt, localValue("2030-03-04T09:00:00.000Z"));
  assert.equal(prefill.endsAt, localValue("2030-03-04T10:30:00.000Z"));
  assert.equal(prefill.timeZone, "Africa/Tunis");
});

test("ordinary Play form ignores invalid timezone parameters and Watch defaults remain unchanged", () => {
  const invalid = playEventPrefillFromSearch(
    new URLSearchParams({ placeId: "place-1", startsAt: "bad", timezone: "Invalid/Zone" }),
    false,
    "UTC",
  );
  assert.equal(invalid.placeId, "place-1");
  assert.equal(invalid.startsAt, "");
  assert.equal(invalid.timeZone, "UTC");

  const watch = playEventPrefillFromSearch(
    new URLSearchParams({ placeId: "place-1", startsAt: "2030-03-04T09:00:00Z", timezone: "UTC" }),
    true,
    "Europe/Paris",
  );
  assert.deepEqual(watch, {
    pitchBookingId: "",
    placeId: "",
    startsAt: "",
    endsAt: "",
    timeZone: "Europe/Paris",
  });
});
