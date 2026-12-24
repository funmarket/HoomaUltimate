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

test("Home anchors 15-minute windows per rail and prioritizes only venues within 15 km", () => {
  const origin = { latitude: 0, longitude: 0 };
  const venue = (km: number) => ({
    name: "Public venue",
    coverUrl: null,
    point: { latitude: (km / 6371) * (180 / Math.PI), longitude: 0 },
  });
  const card = (
    id: string,
    minutes: number,
    km: number,
    activityType = "PLAY_EVENT" as DiscoveryNowItem["activityType"],
  ) => ({ ...event(id, at(minutes), venue(km)), activityType });
  const cards = [
    card("late-near", 21, 2),
    card("early-far", 1, 12),
    card("same-window-near", 6, 2),
    card("next-window", 16, 1),
    card("outside-radius", 2, 15.01),
    card("radius-boundary", 3, 15),
    { ...event("unknown", at(4), null) },
    card("drive-first", 10, 12, "RIDE_OFFERED"),
    card("drive-near", 24, 2, "RIDE_OFFERED"),
    card("watch-first", 10, 12, "WATCH_EVENT"),
    card("watch-near", 24, 2, "WATCH_EVENT"),
    {
      ...event("old-listing", at(1), null),
      startsAt: null,
      occurredAt: at(-2),
      activityType: "PLACE_LISTING" as const,
    },
    {
      ...event("new-listing", at(1), null),
      startsAt: null,
      occurredAt: at(-1),
      activityType: "PLACE_LISTING" as const,
    },
  ];
  const ids = (point: typeof origin | null) =>
    displayHomeNow(cards, now, point).map(({ id }) => id);
  assert.deepEqual(ids(origin), [
    "same-window-near",
    "early-far",
    "radius-boundary",
    "outside-radius",
    "unknown",
    "next-window",
    "late-near",
    "drive-near",
    "drive-first",
    "watch-near",
    "watch-first",
    "new-listing",
    "old-listing",
  ]);
  assert.deepEqual(ids(null), [
    "early-far",
    "outside-radius",
    "radius-boundary",
    "unknown",
    "same-window-near",
    "next-window",
    "late-near",
    "drive-first",
    "drive-near",
    "watch-first",
    "watch-near",
    "new-listing",
    "old-listing",
  ]);
  assert.deepEqual(ids({ latitude: 91, longitude: 0 }), ids(null));
});
