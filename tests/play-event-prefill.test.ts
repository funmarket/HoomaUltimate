import assert from "node:assert/strict";
import test from "node:test";
import {
  playAgainHref,
  playEventPrefillFromSearch,
  resolvePlayScheduleTime,
} from "../packages/frontend/src/events/play-event-prefill.js";

import { weeklyOccurrences } from "../apps/api/src/modules/events/domain/event-recurrence.js";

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
  assert.equal(prefill.isPlayAgain, false);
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
    isPlayAgain: false,
    communityId: "",
    title: "",
    description: "",
    capacity: "",
    format: "",
    pitchType: "",
    pitchSurface: "",
    skillLevel: "",
    visibility: "",
    placeId: "",
    startsAt: "",
    endsAt: "",
    timeZone: "Europe/Paris",
  });
});

test("Play again copies details but requires a new date and time", () => {
  const previous = {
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
  };
  const href = playAgainHref(previous);
  assert.ok(href.startsWith("/events/new?"));
  const params = new URLSearchParams(href.split("?")[1]);
  assert.equal(params.get("playAgain"), "1");
  for (const key of ["startsAt", "endsAt", "timezone"]) assert.equal(params.has(key), false);
  const prefill = playEventPrefillFromSearch(params, false, "UTC");
  assert.equal(prefill.isPlayAgain, true);
  assert.equal(prefill.communityId, "community-1");
  assert.equal(prefill.placeId, "place-1");
  assert.equal(prefill.title, "Thursday five-a-side");
  assert.equal(prefill.capacity, "10");
  assert.equal(prefill.visibility, "PRIVATE");
  assert.equal(prefill.timeZone, "UTC");
  assert.equal(prefill.description, "");
  assert.equal(prefill.startsAt, "");
  assert.equal(prefill.endsAt, "");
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

test("Play Again ignores stale dates; explicit weekly repeats use the newly selected local time", () => {
  const params = new URLSearchParams({
    type: "PLAY",
    playAgain: "1",
    startsAt: "2027-03-20T17:00:00.000Z",
    endsAt: "2027-03-20T18:00:00.000Z",
    timezone: "Africa/Tunis",
  });
  const prefill = playEventPrefillFromSearch(params, false, "Europe/Paris");
  assert.equal(prefill.startsAt, "");
  assert.equal(prefill.endsAt, "");
  assert.equal(prefill.timeZone, "Europe/Paris");
  assert.deepEqual(
    resolvePlayScheduleTime("", prefill.timeZone, prefill.startsAt, params.get("startsAt")),
    { kind: "INVALID" },
  );
  const start = resolvePlayScheduleTime("2027-03-27T18:00", prefill.timeZone, "", null);
  const end = resolvePlayScheduleTime("2027-03-27T19:00", prefill.timeZone, "", null);
  assert.deepEqual(start, { kind: "OK", iso: "2027-03-27T17:00:00.000Z" });
  assert.deepEqual(end, { kind: "OK", iso: "2027-03-27T18:00:00.000Z" });
  if (start.kind !== "OK" || end.kind !== "OK") throw new Error("Invalid selected schedule");
  const [next] = weeklyOccurrences(new Date(start.iso), new Date(end.iso), prefill.timeZone, 1);
  assert.equal(next?.startsAt.toISOString(), "2027-04-03T16:00:00.000Z");
  assert.equal(next?.endsAt?.toISOString(), "2027-04-03T17:00:00.000Z");
});
