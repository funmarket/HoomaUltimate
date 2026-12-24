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
  const outboxWrites: unknown[] = [];
  const batchReads: unknown[] = [];
  const tx = {
    rideOffer: {
      findMany: async (args: unknown) => {
        assert.deepEqual(args, {
          where: {
            status: { in: ["OPEN", "FULL"] },
            departureAt: { lte: now },
            participations: { none: { status: "ACCEPTED" } },
          },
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
      findMany: async (args: unknown) => {
        batchReads.push(args);
        return [{ id: "seat-3-1" }];
      },
      updateManyAndReturn: async (args: unknown) => {
        participationUpdates.push(args);
        const index = participationUpdates.length;
        const count = index === 3 ? 1 : 2;
        return Array.from({ length: count }, (_, seat) => ({
          id: `seat-${index}-${seat + 1}`,
          attemptNumber: 1,
          passengerUserId: `passenger-${index}-${seat + 1}`,
          rideOfferId: index === 3 ? "accepted-seat-offer" : index === 1 ? "due-open" : "due-full",
        }));
      },
    },
    rideRequest: {
      findMany: async (args: unknown) => {
        batchReads.push(args);
        return requestUpdates.length === 0
          ? [{ id: "request-1-1" }]
          : [{ id: "request-2-1" }, { id: "request-2-2" }];
      },
      updateManyAndReturn: async (args: unknown) => {
        requestUpdates.push(args);
        const count = requestUpdates.length === 1 ? 1 : 2;
        return Array.from({ length: count }, (_, request) => ({
          id: `request-${requestUpdates.length}-${request + 1}`,
          requesterUserId: `requester-${requestUpdates.length}-${request + 1}`,
        }));
      },
    },
    outboxEvent: {
      createMany: async (args: unknown) => {
        outboxWrites.push(args);
        return { count: 1 };
      },
    },
  };
  const database = {
    $transaction: async (run: (client: typeof tx) => unknown) => run(tx),
  } as unknown as Parameters<typeof expireDueRides>[0];

  assert.deepEqual(await expireDueRides(database, now), { expiredOffers: 2, expiredRequests: 3 });
  assert.equal(offerUpdates.length, 2);
  // Every expiry update is guarded so an Offer that gained an accepted seat is never expired.
  assert.deepEqual((offerUpdates[0] as { where: unknown }).where, {
    id: "due-open",
    status: "OPEN",
    departureAt: { lte: now },
    participations: { none: { status: "ACCEPTED" } },
  });
  assert.equal(participationUpdates.length, 3);
  assert.deepEqual(participationUpdates[0], {
    where: { rideOfferId: "due-open", status: { in: ["REQUESTED", "ACCEPTED"] } },
    data: { status: "CANCELLED", cancelledAt: now, cancelReason: "EXPIRED" },
    select: { id: true, attemptNumber: true, passengerUserId: true, rideOfferId: true },
  });
  // Pending requests on Offers kept open by an accepted seat are closed, accepted seats are not touched.
  assert.deepEqual(participationUpdates[2], {
    where: {
      id: { in: ["seat-3-1"] },
      status: "REQUESTED",
      rideOffer: {
        status: { in: ["OPEN", "FULL"] },
        departureAt: { lte: now },
        participations: { some: { status: "ACCEPTED" } },
      },
    },
    data: { status: "CANCELLED", cancelledAt: now, cancelReason: "EXPIRED" },
    select: { id: true, attemptNumber: true, passengerUserId: true, rideOfferId: true },
  });
  // OPEN Requests expire on their own status, so a response accepted at that moment (which makes the
  // Request MATCHED) is never expired under the owner. A MATCHED Request expires too, except one whose
  // selected driver is still ACCEPTED: that selection stays live until the owner fulfils or cancels.
  assert.equal(requestUpdates.length, 2);
  assert.equal(outboxWrites.length, 1);
  assert.deepEqual(requestUpdates[0], {
    where: { id: { in: ["request-1-1"] }, status: "OPEN", expiresAt: { lte: now } },
    data: { status: "EXPIRED", updatedAt: now },
    select: { id: true, requesterUserId: true },
  });
  assert.deepEqual(requestUpdates[1], {
    where: {
      id: { in: ["request-2-1", "request-2-2"] },
      status: "MATCHED",
      expiresAt: { lte: now },
      driverResponses: { none: { status: "ACCEPTED" } },
    },
    data: { status: "EXPIRED", updatedAt: now },
    select: { id: true, requesterUserId: true },
  });
  // Each sweep is bounded and oldest-first, so a backlog never becomes one unbounded transaction.
  assert.deepEqual(
    batchReads.map((args) => {
      const { orderBy, take } = args as { orderBy: unknown; take: number };
      return { orderBy, take };
    }),
    [
      { orderBy: [{ requestedAt: "asc" }, { id: "asc" }], take: 500 },
      { orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: 500 },
      { orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: 500 },
    ],
  );
});
