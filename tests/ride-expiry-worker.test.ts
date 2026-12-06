import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@hooma/database";
import { expireDueRides } from "../apps/worker/src/rides/ride-expiry.js";

test("Ride expiry Worker expires only due mutable Offers and Requests and reconciles participations", async () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const offers = new Map([
    ["due-open", { status: "OPEN", departureAt: new Date(now.getTime() - 1) }],
    ["due-full", { status: "FULL", departureAt: now }],
    ["not-due", { status: "OPEN", departureAt: new Date(now.getTime() + 1) }],
    ["already-departed", { status: "DEPARTED", departureAt: new Date(now.getTime() - 1000) }],
  ]);
  const offerUpdates: unknown[] = [];
  const participationUpdates: unknown[] = [];
  const requestUpdates: unknown[] = [];
  const liftUpdates: unknown[] = [];
  const tx = {
    rideOffer: {
      findMany: async (args: unknown) => {
        assert.deepEqual(args, {
          where: { status: { in: ["OPEN", "FULL"] }, departureAt: { lte: now } },
          orderBy: [{ departureAt: "asc" }, { id: "asc" }],
          take: 100,
          select: { id: true },
        });
        return [...offers.keys()].map((id) => ({ id }));
      },
      updateMany: async (args: unknown) => {
        offerUpdates.push(args);
        return { count: 1 };
      },
    },
    $queryRaw: async (statement: Prisma.Sql) => {
      const id = String(statement.values[0]);
      const offer = offers.get(id);
      return offer ? [{ id, status: offer.status, departureAt: offer.departureAt }] : [];
    },
    rideParticipation: {
      updateMany: async (args: unknown) => {
        participationUpdates.push(args);
        return { count: 2 };
      },
    },
    rideRequest: {
      updateMany: async (args: unknown) => {
        requestUpdates.push(args);
        return { count: 3 };
      },
    },
    rideRequestLiftResponse: {
      updateMany: async (args: unknown) => {
        liftUpdates.push(args);
        return { count: 1 };
      },
    },
  };
  const database = {
    $transaction: async (run: (client: typeof tx) => unknown) => run(tx),
  } as unknown as Parameters<typeof expireDueRides>[0];

  assert.deepEqual(await expireDueRides(database, now), { expiredOffers: 2, expiredRequests: 3 });
  assert.equal(offerUpdates.length, 2);
  assert.equal(participationUpdates.length, 2);
  assert.deepEqual(participationUpdates[0], {
    where: { rideOfferId: "due-open", status: { in: ["REQUESTED", "ACCEPTED"] } },
    data: { status: "CANCELLED", cancelledAt: now },
  });
  assert.deepEqual(requestUpdates[0], {
    where: { status: { in: ["OPEN", "MATCHED"] }, expiresAt: { lte: now } },
    data: { status: "EXPIRED", updatedAt: now },
  });
  // Pending lift replies of the expired Requests are superseded in the same transaction.
  assert.deepEqual(liftUpdates, [
    {
      where: { status: "PENDING", rideRequest: { status: "EXPIRED" } },
      data: { status: "SUPERSEDED", resolvedAt: now },
    },
  ]);
});
