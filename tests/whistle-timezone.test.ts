import assert from "node:assert/strict";
import test from "node:test";
import { canonicalTimeZone, nextLocalMidnight } from "@hooma/domain/time";

for (const [label, now, zone, expected] of [
  ["Tunis before midnight", "2026-12-08T22:59:59.999Z", "Africa/Tunis", "2026-12-08T23:00:00.000Z"],
  ["Tunis at midnight", "2026-12-08T23:00:00.000Z", "Africa/Tunis", "2026-12-09T23:00:00.000Z"],
  ["fractional offset", "2026-12-08T12:00:00.000Z", "Asia/Kathmandu", "2026-12-08T18:15:00.000Z"],
  ["23-hour DST day", "2026-03-08T05:00:00.000Z", "America/New_York", "2026-03-09T04:00:00.000Z"],
  ["25-hour DST day", "2026-11-01T04:00:00.000Z", "America/New_York", "2026-11-02T05:00:00.000Z"],
  ["skipped midnight", "2026-09-06T03:59:59.999Z", "America/Santiago", "2026-09-06T04:00:00.000Z"],
  [
    "date-line skipped date",
    "2011-12-30T09:59:59.999Z",
    "Pacific/Apia",
    "2011-12-30T10:00:00.000Z",
  ],
] as const) {
  test(`local calendar boundary: ${label}`, () => {
    assert.equal(nextLocalMidnight(new Date(now), zone).toISOString(), expected);
  });
}

test("aliases canonicalize and invalid device zones are rejected", () => {
  assert.equal(canonicalTimeZone("US/Eastern"), canonicalTimeZone("America/New_York"));
  assert.throws(() => canonicalTimeZone("Not/A_Timezone"), RangeError);
});

test("transient body storage uses the immutable absolute expiry, including delayed writes", async () => {
  const { RedisWhistleStore } =
    await import("../apps/api/src/modules/whistle/infrastructure/redis-whistle-store.js");
  const commands: readonly string[][] = [];
  const redis = {
    command: async (parts: string[]) => {
      (commands as string[][]).push(parts);
      return "OK";
    },
  };
  const store = new RedisWhistleStore(
    redis as unknown as import("../apps/api/src/infrastructure/redis/redis-client.js").RedisClient,
  );
  const expiry = new Date("2026-03-09T04:00:00.000Z");
  await store.putBody("message", "transient only", expiry);
  assert.deepEqual(commands[0]?.slice(3), ["PXAT", String(expiry.getTime()), "NX"]);
});
