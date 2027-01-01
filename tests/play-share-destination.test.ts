import assert from "node:assert/strict";
import test from "node:test";
import { readPlayRequest } from "../packages/frontend/src/events/play-create-request.ts";

test("missing sharing target uses the selected group's label without changing validation", () => {
  const future = new Date(Date.now() + 86_400_000);
  const startsAt = future.toISOString().slice(0, 16);
  const prefill = { startsAt, endsAt: "", timeZone: "UTC", pitchBookingId: "" };
  const searchParams = new URLSearchParams({ startsAt: future.toISOString() });
  const data = new FormData();
  data.set("startsAt", startsAt);
  data.set("placeId", "existing-pitch");
  data.set("visibility", "PUBLIC");
  data.set("shareKind", "ATHLETES");
  assert.deepEqual(readPlayRequest(data, { prefill, searchParams }), {
    problem: { step: "who", key: "playShareChooseSquad" },
  });
  data.set("shareKind", "HOOMA");
  assert.deepEqual(readPlayRequest(data, { prefill, searchParams }), {
    problem: { step: "who", key: "playShareChooseTarget" },
  });
});
