import assert from "node:assert/strict";
import test from "node:test";
import {
  playAgainHref,
  playEventPrefillFromSearch,
  resolvePlayScheduleTime,
} from "../packages/frontend/src/events/play-event-prefill.js";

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
    communityId: "",
    title: "",
    description: "",
    capacity: "",
    format: "",
    pitchType: "",
    skillLevel: "",
    visibility: "",
    placeId: "",
    startsAt: "",
    endsAt: "",
    timeZone: "Europe/Paris",
  });
});

test("Play again carries the game one week forward and round-trips through the prefill", () => {
  const href = playAgainHref({
    communityId: "community-1",
    placeId: "place-1",
    title: "Thursday five-a-side",
    description: null,
    startsAt: "2026-12-10T18:00:00.000Z",
    endsAt: "2026-12-10T19:00:00.000Z",
    timezone: "Africa/Tunis",
    capacity: 10,
    playDetails: {
      pitchType: "FIVE_A_SIDE",
      skillLevel: "MIXED",
      format: "FIVE_V_FIVE",
      visibility: "PRIVATE",
    },
  });
  assert.ok(href.startsWith("/events/new?"));
  const prefill = playEventPrefillFromSearch(new URLSearchParams(href.split("?")[1]), false, "UTC");
  assert.equal(prefill.communityId, "community-1");
  assert.equal(prefill.placeId, "place-1");
  assert.equal(prefill.title, "Thursday five-a-side");
  assert.equal(prefill.capacity, "10");
  assert.equal(prefill.visibility, "PRIVATE");
  assert.equal(prefill.timeZone, "Africa/Tunis");
  assert.equal(prefill.description, "");
  assert.equal(prefill.startsAt, localValue("2026-12-17T18:00:00.000Z"));
  assert.equal(prefill.endsAt, localValue("2026-12-17T19:00:00.000Z"));
});

test("Play input rejects shifted or repeated device-local times but preserves a booked instant", () => {
  const zone = "Europe/Paris";
  assert.deepEqual(resolvePlayScheduleTime("2027-03-28T02:30", zone, "", null), {
    kind: "NONEXISTENT",
  });
  assert.deepEqual(resolvePlayScheduleTime("2027-10-31T02:30", zone, "", null), {
    kind: "AMBIGUOUS",
  });
  assert.deepEqual(
    resolvePlayScheduleTime(
      "2027-10-31T02:30",
      zone,
      "2027-10-31T02:30",
      "2027-10-31T01:30:00.000Z",
    ),
    { kind: "OK", iso: "2027-10-31T01:30:00.000Z" },
  );
  assert.deepEqual(resolvePlayScheduleTime("2027-10-31T04:00", zone, "", null), {
    kind: "OK",
    iso: "2027-10-31T03:00:00.000Z",
  });
});
