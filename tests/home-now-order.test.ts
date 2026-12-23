import assert from "node:assert/strict";
import test from "node:test";
import type { DiscoveryEventRecord } from "../apps/api/src/modules/discovery/application/discovery.repository.js";
import { DiscoveryService } from "../apps/api/src/modules/discovery/application/discovery.service.js";

test("Home prioritizes the next start before community preference and applies its cap after ranking", async () => {
  const now = new Date("2030-05-20T10:00:00Z");
  function match(id: string, minutes: number, communityId: string): DiscoveryEventRecord {
    return {
      kind: "EVENT",
      id,
      type: "PLAY",
      title: id,
      description: null,
      startsAt: new Date(now.getTime() + minutes * 60_000),
      endsAt: null,
      context: { communityId, communityName: null, city: null, houma: null },
    };
  }
  const service = new DiscoveryService({
    listCurrent: async () => [
      match("local-later", 180, "local"),
      match("c-starts-sooner", 15, "elsewhere"),
      match("a-starts-sooner", 15, "elsewhere"),
      match("started-play", -1, "local"),
    ],
  });
  const result = await service.now(now, 2, "local", "soonest");
  assert.deepEqual(
    result.items.map(({ sourceId }) => sourceId),
    ["a-starts-sooner", "c-starts-sooner"],
  );
});

test("Home merges additional canonical sources, drops expired cards, and keeps the scoped link on duplicates", async () => {
  const now = new Date("2030-05-20T10:00:00.000Z");
  const context = { communityId: null, communityName: null, city: null, houma: null };
  function card(id: string, startsAt: string | null, displayUntil?: string, scoped = false) {
    return {
      id,
      sourceId: id,
      sourceDomain: "RIDES" as const,
      activityType: "RIDE_NEEDED" as const,
      href: scoped
        ? `/rides/requests/${id}?community=member-community&kind=ATHLETES`
        : `/rides/requests/${id}`,
      title: id,
      summary: null,
      sourceLabel: "Ride",
      urgency: "ACTIVE" as const,
      startsAt,
      endsAt: null,
      occurredAt: null,
      context,
      ...(displayUntil ? { displayUntil } : {}),
    };
  }
  const at = (m: number) => new Date(now.getTime() + m * 60000).toISOString();
  const service = new DiscoveryService(
    { listCurrent: async () => [] },
    {
      read: async (_now: Date, viewer?: string) => ({
        items: [
          card("later", at(40), at(80)),
          card("soon", at(10), at(30)),
          card("expired", at(3), at(0)),
          ...(viewer ? [card("soon", at(10), at(30), true)] : []),
        ],
        partial: false,
      }),
    },
  );
  const publicPage = await service.now(now, 2, undefined, "soonest");
  assert.deepEqual(
    publicPage.items.map(({ href }) => href),
    ["/rides/requests/soon", "/rides/requests/later"],
  );
  const memberPage = await service.now(now, 2, undefined, "soonest", "viewer");
  assert.deepEqual(
    memberPage.items.map(({ href }) => href),
    ["/rides/requests/soon?community=member-community&kind=ATHLETES", "/rides/requests/later"],
  );
});

test("Home section layout caps each rail independently without duplicating cards", async () => {
  const now = new Date("2030-05-20T10:00:00Z");
  const context = { communityId: null, communityName: null, city: null, houma: null };
  const card = (id: string, activityType: "PLAY_EVENT" | "RIDE_OFFERED" | "GEAR_UP_PRODUCT") => ({
    id,
    sourceId: id,
    activityType,
    sourceDomain: "EVENTS" as const,
    href: "/events/" + id,
    title: id,
    summary: null,
    sourceLabel: activityType,
    urgency: "UPCOMING" as const,
    startsAt: "2030-05-21T10:00:00Z",
    occurredAt: null,
    endsAt: null,
    context,
  });
  const service = new DiscoveryService(
    { listCurrent: async () => [] },
    {
      read: async () => ({
        partial: false,
        items: [
          card("a-play", "PLAY_EVENT"),
          card("b-play", "PLAY_EVENT"),
          card("c-play", "PLAY_EVENT"),
          card("d-ride", "RIDE_OFFERED"),
          card("e-other", "GEAR_UP_PRODUCT"),
        ],
      }),
    },
  );
  const result = await service.now(now, 2, undefined, "soonest", undefined, "sections");
  assert.deepEqual(
    result.items.map(({ id }) => id),
    ["a-play", "b-play", "d-ride", "e-other"],
  );
});
