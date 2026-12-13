import assert from "node:assert/strict";
import test from "node:test";
import { eventCreateSchema } from "@hooma/contracts";
import { weeklyOccurrences } from "../apps/api/src/modules/events/domain/event-recurrence.js";

test("weekly occurrences keep the local start time across a daylight-saving change", () => {
  // 19:00 in Paris on Wed 25 Mar 2026 (UTC+1); the clocks go forward on 29 Mar (UTC+2).
  const startsAt = new Date("2026-03-25T18:00:00Z");
  const endsAt = new Date("2026-03-25T19:30:00Z");
  const [next, after] = weeklyOccurrences(startsAt, endsAt, "Europe/Paris", 2);
  assert.equal(next!.startsAt.toISOString(), "2026-04-01T17:00:00.000Z");
  assert.equal(next!.endsAt!.toISOString(), "2026-04-01T18:30:00.000Z");
  assert.equal(after!.startsAt.toISOString(), "2026-04-08T17:00:00.000Z");
  assert.deepEqual(weeklyOccurrences(startsAt, null, "Africa/Tunis", 0), []);
  assert.equal(
    weeklyOccurrences(startsAt, null, "Africa/Tunis", 1)[0]!.startsAt.toISOString(),
    "2026-04-01T18:00:00.000Z",
  );
});

test("only a Play game outside a pitch reservation may repeat, up to twelve games", () => {
  const base = {
    communityId: "c1",
    title: "Thursday five-a-side",
    startsAt: "2026-12-17T18:00:00.000Z",
    timezone: "Africa/Tunis",
    play: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE" },
  };
  assert.equal(eventCreateSchema.safeParse({ ...base, repeatWeeks: 11 }).success, true);
  assert.equal(eventCreateSchema.safeParse({ ...base, repeatWeeks: 12 }).success, false);
  assert.equal(
    eventCreateSchema.safeParse({ ...base, repeatWeeks: 2, pitchBookingId: "b1" }).success,
    false,
  );
  assert.equal(eventCreateSchema.parse(base).repeatWeeks, 0);
});
