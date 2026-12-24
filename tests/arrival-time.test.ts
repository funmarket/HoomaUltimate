import assert from "node:assert/strict";
import test from "node:test";
import { formatArrival } from "../packages/frontend/src/time/arrival-time.ts";

test("arrival shows the date only when it is not today", () => {
  const now = new Date(2026, 11, 11, 20, 0);
  const today = new Date(2026, 11, 11, 22, 30);
  const pastMidnight = new Date(2026, 11, 12, 0, 40);
  const time = { hour: "numeric", minute: "2-digit" } as const;
  assert.equal(formatArrival(today, now), today.toLocaleTimeString(undefined, time));
  assert.notEqual(
    formatArrival(pastMidnight, now),
    pastMidnight.toLocaleTimeString(undefined, time),
  );
  assert.ok(formatArrival(pastMidnight, now).includes("12"));
});
