import assert from "node:assert/strict";
import test from "node:test";
import { nextRideDiscoveryRefreshDelay } from "../packages/frontend/src/rides/ride-discovery-refresh.ts";

test("refreshes discovery at the earliest future lifecycle cutoff", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(
    nextRideDiscoveryRefreshDelay(["2026-12-01T00:00:30Z", "2026-12-01T00:02:00Z"], now),
    30_000,
  );
});

test("refreshes overdue records promptly and ignores invalid timestamps", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(nextRideDiscoveryRefreshDelay(["invalid", "2026-11-30T23:59:59Z"], now), 1_000);
  assert.equal(nextRideDiscoveryRefreshDelay(["invalid"], now), null);
});

test("bounds distant lifecycle cutoffs to the browser timer limit", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(nextRideDiscoveryRefreshDelay(["2030-12-01T00:00:00Z"], now), 2_147_000_000);
});
