import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideRequestResponseRepository } from "../apps/api/src/modules/rides/matching/infrastructure/prisma-ride-request-response.repository.js";

type Step = string;

/** A transaction double that records the order of the Request lock, visibility read and writes. */
function createRepository(options: {
  visible: boolean;
  audienceScope: "GLOBAL" | "COMMUNITY" | "DRIVER";
  invitedDriverUserId?: string;
}) {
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
          invitedDriverUserId: options.invitedDriverUserId ?? null,
          matchDayLeg: options.audienceScope === "DRIVER" ? null : "TO_GAME",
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

test("only the driver a trip was asked from can reply to it", async () => {
  const asked = createRepository({
    visible: false,
    audienceScope: "DRIVER",
    invitedDriverUserId: "driver-1",
  });
  await asked.repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.deepEqual(asked.steps, ["lock-request", "create"]);

  const other = createRepository({
    visible: true,
    audienceScope: "DRIVER",
    invitedDriverUserId: "driver-2",
  });
  await assert.rejects(
    other.repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" }),
    { code: "RIDE_REQUEST_RESPONSE_FORBIDDEN" },
  );
  assert.equal(other.steps.includes("create"), false);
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
  const member = (userId: string) => ({ memberships: [{ userId }] });
  let communities: Array<Record<string, unknown>> = [];
  let athletes: Array<Record<string, unknown>> = [];
  const audienceQueries: Array<Record<string, unknown>> = [];
  const athletesQueries: Array<Record<string, unknown>> = [];
  const db = {
    rideRequestDriverResponse: {
      findMany: async () =>
        [
          ["global", "GLOBAL", "OPEN"],
          ["shared", "COMMUNITY", "OPEN"],
          ["athletic", "COMMUNITY", "OPEN"],
          ["closed", "COMMUNITY", "CANCELLED"],
        ].map(([id, scope, status]) => ({
          ...responseRow(`${id}`),
          rideRequest: requestRow(`${id}`, `${scope}`, `${status}`),
        })),
    },
    rideRequestCommunityAudience: {
      findMany: async (args: Record<string, unknown>) => {
        audienceQueries.push(args);
        return communities;
      },
    },
    rideRequestAthletesAudience: {
      findMany: async (args: Record<string, unknown>) => {
        athletesQueries.push(args);
        return athletes;
      },
    },
  };
  const repository = new PrismaRideRequestResponseRepository(db as unknown as PrismaClient);
  const links = async () =>
    (await repository.listForDriver("driver-1", { limit: 20 })).items.map(
      (item) => item.detailHref,
    );

  // The first Community the requester is still active in wins; one they left is skipped.
  communities = [
    { rideRequestId: "shared", communityId: "left", community: { memberships: [] } },
    { rideRequestId: "shared", communityId: "community-1", community: member("requester-1") },
    { rideRequestId: "shared", communityId: "community-2", community: member("requester-1") },
  ];
  athletes = [
    {
      rideRequestId: "athletic",
      athletesCommunityId: "athletes-1",
      athletesCommunity: member("requester-1"),
    },
  ];
  assert.deepEqual(await links(), [
    "/rides/requests/global",
    "/rides/requests/shared?community=community-1",
    "/rides/requests/athletic?community=athletes-1&kind=ATHLETES",
    null,
  ]);
  // One read per audience table for the whole page, never one per row; closed Requests are not asked for.
  assert.equal(audienceQueries.length, 1);
  assert.equal(athletesQueries.length, 1);
  assert.deepEqual((audienceQueries[0]?.where as { rideRequestId: unknown }).rideRequestId, {
    in: ["shared", "athletic"],
  });
  assert.deepEqual((athletesQueries[0]?.where as { rideRequestId: unknown }).rideRequestId, {
    in: ["athletic"],
  });

  // No shared group: no link.
  communities = [
    { rideRequestId: "shared", communityId: "community-1", community: { memberships: [] } },
  ];
  athletes = [];
  assert.deepEqual(await links(), ["/rides/requests/global", null, null, null]);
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
