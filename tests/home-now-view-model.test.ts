import assert from "node:assert/strict";
import test from "node:test";
import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import { displayHomeNow } from "../packages/frontend/src/discovery/home-now-view-model.js";

const now = Date.parse("2030-12-21T18:00:00Z");
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const event = (
  id: string,
  startsAt: string,
  publicVenue: DiscoveryNowItem["publicVenue"],
): DiscoveryNowItem => ({
  id,
  startsAt,
  publicVenue,
  sourceId: id,
  sourceDomain: "EVENTS",
  activityType: "PLAY_EVENT",
  href: `/events/${id}`,
  title: id,
  summary: null,
  sourceLabel: "PLAY",
  urgency: "UPCOMING",
  endsAt: null,
  occurredAt: null,
  context: { communityId: null, communityName: null, city: null, houma: null },
});

test("Home keeps sooner first, breaks equal starts by authorized venue distance, and drops at the cutoff", () => {
  const point = { latitude: 36.8, longitude: 10.18 };
  const venue = (latitude: number) => ({
    name: "Public venue",
    coverUrl: null,
    point: { latitude, longitude: 10.18 },
  });
  const items = [
    event("soon", at(10), venue(36.85)),
    event("tied-far", at(30), venue(36.9)),
    event("tied-unknown", at(30), null),
    event("tied-near", at(30), venue(36.81)),
    { ...event("expired", at(120), venue(36.8)), displayUntil: at(0) },
  ];
  assert.deepEqual(
    displayHomeNow(items, now, point).map(({ id }) => id),
    ["soon", "tied-near", "tied-far", "tied-unknown"],
  );
  assert.deepEqual(
    displayHomeNow(items, now, null).map(({ id }) => id),
    ["soon", "tied-far", "tied-unknown", "tied-near"],
  );
});
