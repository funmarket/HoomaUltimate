import assert from "node:assert/strict";
import test from "node:test";
import type { PublicEvent } from "@hooma/contracts/events";
import {
  canReplayPlayMatch,
  playAgainHref,
  playEventPrefillFromMatch,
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

test("Play Again reuses editable details without putting private data or the schedule in the link", () => {
  const previous = {
    id: "past-private",
    type: "PLAY",
    status: "COMPLETED",
    communityId: "community-1",
    placeId: null,
    venueName: "Municipal pitch",
    address: "17 Rue du Stade, Tunis",
    title: "Thursday five-a-side",
    description: "Meet by the side gate",
    startsAt: "2026-12-10T18:00:00.000Z",
    endsAt: "2026-12-10T19:00:00.000Z",
    timezone: "Africa/Tunis",
    capacity: 10,
    playDetails: {
      pitchType: "FIVE_A_SIDE",
      pitchSurface: "SYNTHETIC_TURF",
      venueCity: "Tunis",
      venueCountryCode: "TN",
      skillLevel: "MIXED",
      format: "FIVE_V_FIVE",
      visibility: "PRIVATE",
      displayFrequency: "MONTHLY",
      reconfirmationEnabled: true,
      pitchContribution: { kind: "PAID", amountMinor: 3500, currency: "TND" },
    },
  } as PublicEvent;
  assert.equal(playAgainHref(previous.id), "/events/new?type=PLAY&replayFrom=past-private");
  const now = Date.parse("2026-12-11T00:00:00Z");
  assert.equal(canReplayPlayMatch(previous, now), true);
  assert.equal(canReplayPlayMatch({ ...previous, status: "CANCELLED" }, now), false);
  assert.equal(canReplayPlayMatch({ ...previous, type: "WATCH" }, now), false);
  assert.equal(canReplayPlayMatch({ ...previous, startsAt: "2026-12-11T01:00:00Z" }, now), false);
  const prefill = playEventPrefillFromMatch(previous, "UTC");
  assert.equal(prefill.isPlayAgain, true);
  assert.equal(prefill.communityId, "community-1");
  assert.equal(prefill.placeId, "");
  assert.deepEqual(prefill.manualVenue, {
    name: previous.venueName,
    address: previous.address,
    pin: null,
    city: "Tunis",
    countryCode: "TN",
  });
  const pinned = playEventPrefillFromMatch({
    ...previous,
    venuePin: { latitude: 36.8065, longitude: 10.1815 },
  } as PublicEvent);
  assert.deepEqual(pinned.manualVenue?.pin, { latitude: 36.8065, longitude: 10.1815 });
  assert.equal(prefill.title, previous.title);
  assert.equal(prefill.description, previous.description);
  assert.equal(prefill.capacity, "10");
  assert.equal(prefill.visibility, "PRIVATE");
  assert.equal(prefill.pitchSurface, "SYNTHETIC_TURF");
  assert.equal(prefill.displayFrequency, "MONTHLY");
  assert.equal(prefill.reconfirmationEnabled, true);
  assert.deepEqual(prefill.pitchContribution, previous.playDetails?.pitchContribution);
  assert.equal(prefill.timeZone, "UTC");
  for (const key of ["pitchBookingId", "startsAt", "endsAt"] as const)
    assert.equal(prefill[key], "");
  assert.equal(
    playEventPrefillFromMatch({ ...previous, placeId: "pitch-1" }).manualVenue,
    undefined,
  );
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
