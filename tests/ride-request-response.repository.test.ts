import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideRequestResponseRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-request-response.repository.js";

type Step = string;

/** A transaction double that records the order of the Request lock, visibility read and writes. */
function createRepository(options: { visible: boolean; audienceScope: "GLOBAL" | "COMMUNITY" }) {
  const steps: Step[] = [];
  const outboxWrites: unknown[] = [];
  const bulkResponseUpdates: unknown[] = [];
  const tx = {
    // Only the Request row lock is raw SQL: there is no Community membership lock any more.
    $queryRaw: async (query: { sql?: string; strings?: readonly string[] }) => {
      const text = (query.sql ?? query.strings?.join("?") ?? "").replace(/\s+/g, " ");
      assert.match(text, /FROM "RideRequest"/);
      assert.doesNotMatch(text, /CommunityMembership/);
      steps.push("lock-request");
      return [
        {
          id: "request-1",
          requesterUserId: "requester-1",
          status: "OPEN",
          expiresAt: new Date(Date.now() + 3_600_000),
          audienceScope: options.audienceScope,
          matchDayLeg: "TO_GAME",
          endpointPolicy: null,
        },
      ];
    },
    rideRequest: {
      // The existing Request visibility rule, reused unchanged for a reply.
      findFirst: async () => {
        steps.push("visibility");
        return options.visible ? { id: "request-1" } : null;
      },
      update: async () => ({ id: "request-1" }),
    },
    rideRequestDriverResponse: {
      findUnique: async () => null,
      findFirst: async () => ({
        id: "response-1",
        rideRequestId: "request-1",
        driverUserId: "driver-1",
        status: "OFFERED",
        createdAt: new Date(),
        respondedAt: null,
      }),
      update: async () => {
        steps.push("select-driver");
        return {
          id: "response-1",
          rideRequestId: "request-1",
          driverUserId: "driver-1",
          status: "ACCEPTED",
          createdAt: new Date(),
          respondedAt: new Date(),
        };
      },
      updateMany: async () => ({ count: 0 }),
      updateManyAndReturn: async (args: unknown) => {
        bulkResponseUpdates.push(args);
        return [];
      },
      create: async () => {
        steps.push("create");
        return {
          id: "response-1",
          rideRequestId: "request-1",
          driverUserId: "driver-1",
          status: "OFFERED",
          createdAt: new Date(),
          respondedAt: null,
        };
      },
    },
    outboxEvent: {
      createMany: async (args: unknown) => {
        outboxWrites.push(args);
        return { count: 1 };
      },
    },
  };
  const db = { $transaction: async (run: (client: unknown) => unknown) => run(tx) };
  return {
    repository: new PrismaRideRequestResponseRepository(db as unknown as PrismaClient),
    steps,
    outboxWrites,
    bulkResponseUpdates,
  };
}

test("a Community reply takes the Request lock, reuses the Request visibility rule, then saves", async () => {
  const { repository, steps, outboxWrites } = createRepository({
    visible: true,
    audienceScope: "COMMUNITY",
  });
  await repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.deepEqual(steps, ["lock-request", "visibility", "create"]);
  assert.equal(outboxWrites.length, 1);
});

test("a driver who cannot see the Community Request cannot save a reply", async () => {
  const { repository, steps } = createRepository({ visible: false, audienceScope: "COMMUNITY" });
  await assert.rejects(
    repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" }),
    { code: "RIDE_REQUEST_RESPONSE_FORBIDDEN" },
  );
  assert.equal(steps.includes("create"), false);
});

test("a Global Request reply needs no Community visibility check", async () => {
  const { repository, steps, outboxWrites } = createRepository({
    visible: false,
    audienceScope: "GLOBAL",
  });
  await repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.deepEqual(steps, ["lock-request", "create"]);
  assert.equal(outboxWrites.length, 1);
});

test("selecting a saved reply takes the Request lock and never rechecks Community membership", async () => {
  const { repository, steps, outboxWrites, bulkResponseUpdates } = createRepository({
    visible: false,
    audienceScope: "COMMUNITY",
  });
  const decided = await repository.decide({
    rideRequestId: "request-1",
    responseId: "response-1",
    requesterUserId: "requester-1",
    decision: "ACCEPTED",
  });
  assert.equal(decided.status, "ACCEPTED");
  assert.deepEqual(steps, ["lock-request", "select-driver"]);
  assert.equal(bulkResponseUpdates.length, 1);
  const bulkResponseUpdate = bulkResponseUpdates[0] as {
    where: unknown;
    data: { status: string; respondedAt: unknown };
    select: unknown;
  };
  assert.deepEqual(bulkResponseUpdate.where, {
    rideRequestId: "request-1",
    status: "OFFERED",
    id: { not: "response-1" },
  });
  assert.equal(bulkResponseUpdate.data.status, "REJECTED");
  assert.ok(bulkResponseUpdate.data.respondedAt instanceof Date);
  assert.deepEqual(bulkResponseUpdate.select, { id: true, driverUserId: true, status: true });
  assert.equal(outboxWrites.length, 1);
});

test("repeating the same accepted selection is idempotent and does not enqueue another notice", async () => {
  const steps: string[] = [];
  const notices: unknown[] = [];
  let requestStatus = "OPEN";
  let responseStatus = "OFFERED";
  const responseRow = () => ({
    id: "response-1",
    rideRequestId: "request-1",
    driverUserId: "driver-1",
    status: responseStatus,
    createdAt: savedAt,
    respondedAt: responseStatus === "OFFERED" ? null : savedAt,
    meetingPointSharedAt: null,
    driverConfirmedPickupAt: null,
    passengerConfirmedPickupAt: null,
  });
  const tx = {
    $queryRaw: async () => {
      steps.push("lock-request");
      return [
        {
          id: "request-1",
          requesterUserId: "requester-1",
          status: requestStatus,
          expiresAt: new Date(Date.now() + 60_000),
          audienceScope: "GLOBAL",
          matchDayLeg: "TO_GAME",
          endpointPolicy: null,
        },
      ];
    },
    rideRequest: {
      update: async ({ data }: { data: { status: string } }) => {
        steps.push("match-request");
        requestStatus = data.status;
      },
    },
    rideRequestDriverResponse: {
      findFirst: async () => responseRow(),
      update: async ({ data }: { data: { status: string } }) => {
        steps.push("select-driver");
        responseStatus = data.status;
        return responseRow();
      },
      updateManyAndReturn: async () => [],
    },
    outboxEvent: {
      createMany: async (args: unknown) => {
        notices.push(args);
        return { count: 1 };
      },
    },
  };
  const db = { $transaction: async (run: (client: unknown) => unknown) => run(tx) };
  const repository = new PrismaRideRequestResponseRepository(db as unknown as PrismaClient);

  const first = await repository.decide({
    rideRequestId: "request-1",
    responseId: "response-1",
    requesterUserId: "requester-1",
    decision: "ACCEPTED",
  });
  assert.equal(first.status, "ACCEPTED");
  assert.equal(notices.length, 1);
  assert.deepEqual(steps, ["lock-request", "select-driver", "match-request"]);

  steps.length = 0;
  const retry = await repository.decide({
    rideRequestId: "request-1",
    responseId: "response-1",
    requesterUserId: "requester-1",
    decision: "ACCEPTED",
  });
  assert.equal(retry.status, "ACCEPTED");
  assert.deepEqual(steps, ["lock-request"]);
  assert.equal(notices.length, 1);
});

const savedAt = new Date("2026-12-01T10:00:00.000Z");
const responseRow = (id: string) => ({
  id,
  rideRequestId: "request-1",
  driverUserId: `driver-${id}`,
  status: "OFFERED",
  createdAt: savedAt,
  respondedAt: null,
});

test("the owner list pages by cursor and reports whether more drivers remain", async () => {
  const seen: Array<Record<string, unknown>> = [];
  const db = {
    rideRequest: { findFirst: async () => ({ id: "request-1" }) },
    rideRequestDriverResponse: {
      findMany: async (args: Record<string, unknown>) => {
        seen.push(args);
        return ["r1", "r2", "r3"].map(responseRow);
      },
    },
  };
  const repository = new PrismaRideRequestResponseRepository(db as unknown as PrismaClient);
  const page = await repository.listForRequester("request-1", "requester-1", {
    limit: 2,
    cursor: "r0",
  });
  assert.deepEqual(
    page?.items.map((item) => item.id),
    ["r1", "r2"],
  );
  assert.equal(page?.nextCursor, "r2");
  assert.equal(seen[0]?.take, 3);
  assert.deepEqual(seen[0]?.cursor, { id: "r0" });
  assert.deepEqual(seen[0]?.orderBy, [{ createdAt: "asc" }, { id: "asc" }]);
});

test("a driver's history link needs an authorized Community context and never guesses one", async () => {
  const future = new Date(Date.now() + 3_600_000);
  const requestRow = (id: string, audienceScope: string, status = "OPEN") => ({
    id,
    context: "GENERAL",
    status,
    audienceScope,
    requesterUserId: "requester-1",
    destinationPlaceId: null,
    eventId: null,
    customDestinationLabel: "Stadium",
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: future,
    passengerCount: 1,
    compensationType: "FREE",
    compensationAmountMinor: null,
    compensationCurrency: null,
    compensationBasis: null,
    note: null,
    matchDayLeg: "TO_GAME",
    endpointPolicy: null,
    expiresAt: future,
    createdAt: savedAt,
    updatedAt: savedAt,
    destinationEvent: null,
    destinationPlace: null,
  });
  let authorized: string | null = "community-1";
  const audienceQueries: Array<Record<string, unknown>> = [];
  const db = {
    rideRequestDriverResponse: {
      findMany: async () =>
        [
          ["global", "GLOBAL", "OPEN"],
          ["shared", "COMMUNITY", "OPEN"],
          ["closed", "COMMUNITY", "CANCELLED"],
        ].map(([id, scope, status]) => ({
          ...responseRow(`${id}`),
          rideRequest: requestRow(`${id}`, `${scope}`, `${status}`),
        })),
    },
    rideRequestCommunityAudience: {
      findFirst: async (args: Record<string, unknown>) => {
        audienceQueries.push(args);
        return authorized ? { communityId: authorized } : null;
      },
    },
  };
  const repository = new PrismaRideRequestResponseRepository(db as unknown as PrismaClient);
  const withContext = await repository.listForDriver("driver-1", { limit: 20 });
  assert.deepEqual(
    withContext.items.map((item) => item.detailHref),
    ["/rides/requests/global", "/rides/requests/shared?community=community-1", null],
  );
  assert.equal(withContext.items[0]?.request.matchDayLeg, "TO_GAME");
  assert.equal(audienceQueries.length, 1);
  assert.match(JSON.stringify(audienceQueries[0]), /requester-1/);

  authorized = null;
  const without = await repository.listForDriver("driver-1", { limit: 20 });
  assert.deepEqual(
    without.items.map((item) => item.detailHref),
    ["/rides/requests/global", null, null],
  );
});

test("the driver's active selection read keeps only this driver's accepted response on a MATCHED Request", async () => {
  const wheres: Array<Record<string, unknown>> = [];
  const db = {
    rideRequestDriverResponse: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        wheres.push(args.where);
        return [];
      },
    },
  };
  const repository = new PrismaRideRequestResponseRepository(db as unknown as PrismaClient);
  await repository.listForDriver("driver-1", { limit: 20 });
  await repository.listForDriver("driver-1", { limit: 20, selection: "active" });
  assert.deepEqual(wheres[0], { driverUserId: "driver-1" });
  // Scoped to the actor in the same query, so another driver's selection can never be returned.
  assert.deepEqual(wheres[1], {
    driverUserId: "driver-1",
    status: "ACCEPTED",
    rideRequest: { status: "MATCHED" },
  });
});
