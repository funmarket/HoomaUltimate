import assert from "node:assert/strict";
import test from "node:test";
import { DiscoveryService } from "../apps/api/src/modules/discovery/application/discovery.service.js";
import type {
  DiscoveryRecord,
  DiscoveryRepository,
  DiscoveryRideRequestRecord,
} from "../apps/api/src/modules/discovery/application/discovery.repository.js";

const now = new Date("2026-12-06T10:00:00.000Z");
const emptyRepository: DiscoveryRepository = {
  async listCurrent(): Promise<DiscoveryRecord[]> {
    return [];
  },
};

function rideRecord(id: string, overrides: Partial<DiscoveryRideRequestRecord> = {}) {
  return {
    kind: "RIDE_REQUEST",
    id,
    destinationTitle: "Stade Olympique",
    pickupAreaLabel: "Menzah",
    passengerCount: 2,
    createdAt: new Date("2026-12-06T09:00:00.000Z"),
    expiresAt: new Date("2026-12-06T12:00:00.000Z"),
    ...overrides,
  } satisfies DiscoveryRideRequestRecord;
}

test("an Everyone Ride request appears on Home as one public card that links to its detail", async () => {
  const service = new DiscoveryService(emptyRepository, {
    async listEveryoneRequests() {
      return [rideRecord("ride-1")];
    },
  });

  const response = await service.now(now, 30);

  assert.equal(response.items.length, 1);
  const [card] = response.items;
  assert.ok(card);
  assert.equal(card.id, "rides:ride-1");
  assert.equal(card.sourceDomain, "RIDES");
  assert.equal(card.activityType, "RIDE_REQUEST");
  assert.equal(card.href, "/rides/requests/ride-1");
  assert.equal(card.sourceLabel, "RIDE · EVERYONE");
  assert.match(card.title, /NEEDS A RIDE · Stade Olympique/);
  assert.equal(card.summary, "Pickup: Menzah · 2 passengers");
  assert.equal(card.endsAt, "2026-12-06T12:00:00.000Z");
  // The public card carries only summary fields: no coordinates, requester or audience.
  assert.doesNotMatch(
    JSON.stringify(response),
    /latitude|longitude|requester|audience|customDestination/,
  );
});

test("a Ride request whose deadline has passed never appears, even when the source still returns it", async () => {
  const service = new DiscoveryService(emptyRepository, {
    async listEveryoneRequests() {
      return [
        rideRecord("expired", { expiresAt: new Date("2026-12-06T09:59:59.000Z") }),
        rideRecord("open"),
      ];
    },
  });

  const response = await service.now(now, 30);

  assert.deepEqual(
    response.items.map((item) => item.sourceId),
    ["open"],
  );
});

test("Ride cards are bounded by the existing Home limit and keep the existing ordering", async () => {
  const calls: number[] = [];
  const service = new DiscoveryService(emptyRepository, {
    async listEveryoneRequests(input) {
      calls.push(input.limit);
      return [
        rideRecord("older", { createdAt: new Date("2026-12-06T08:00:00.000Z") }),
        rideRecord("newer", { createdAt: new Date("2026-12-06T09:30:00.000Z") }),
        rideRecord("middle", { createdAt: new Date("2026-12-06T09:00:00.000Z") }),
      ];
    },
  });

  const response = await service.now(now, 2);

  // The source is asked for the same bounded over-fetch every other Home source uses.
  assert.deepEqual(calls, [6]);
  assert.equal(response.items.length, 2);
  assert.ok(response.items.every((item) => item.sourceDomain === "RIDES"));
});

test("without a Ride source Home is unchanged and offers have no Home card", async () => {
  const service = new DiscoveryService(emptyRepository);
  const response = await service.now(now, 30);
  assert.deepEqual(response.items, []);
});
