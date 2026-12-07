import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideRequestResponseRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-request-response.repository.js";

type Step = string;

/** A transaction double that records the order of the Request lock, Community lock and audience read. */
function createRepository(options: {
  eligible: boolean;
  audienceScope: "GLOBAL" | "COMMUNITY";
  /** The Request expires this long after it is locked (default: an hour). */
  expiresInMs?: number;
  /** How long the Community membership lock makes the transaction wait. */
  membershipWaitMs?: number;
}) {
  const steps: Step[] = [];
  const responses: Array<{ id: string; status: string }> = [];
  const tx = {
    $queryRaw: async (query: { sql?: string; strings?: readonly string[] }) => {
      const text = (query.sql ?? query.strings?.join("?") ?? "").replace(/\s+/g, " ");
      if (text.includes('FROM "RideRequest"')) {
        steps.push("lock-request");
        return [
          {
            id: "request-1",
            requesterUserId: "requester-1",
            status: "OPEN",
            expiresAt: new Date(Date.now() + (options.expiresInMs ?? 3_600_000)),
            audienceScope: options.audienceScope,
            matchDayLeg: "TO_GAME",
            endpointPolicy: null,
          },
        ];
      }
      assert.match(text, /FROM "CommunityMembership"/);
      assert.match(text, /FOR SHARE OF m/);
      steps.push("lock-membership");
      if (options.membershipWaitMs)
        await new Promise((resolve) => setTimeout(resolve, options.membershipWaitMs));
      return [];
    },
    rideRequestCommunityAudience: {
      findMany: async () => {
        steps.push("read-audience");
        return [{ communityId: "community-1" }];
      },
      // The shared-Community decision: one targeted Community where both users are active.
      findFirst: async () => {
        steps.push("audience-decision");
        return options.eligible ? { communityId: "community-1" } : null;
      },
    },
    rideRequest: {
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
      create: async () => {
        steps.push("create");
        const created = {
          id: "response-1",
          rideRequestId: "request-1",
          driverUserId: "driver-1",
          status: "OFFERED",
          createdAt: new Date(),
          respondedAt: null,
        };
        responses.push(created);
        return created;
      },
    },
  };
  const db = { $transaction: async (run: (client: unknown) => unknown) => run(tx) };
  return {
    repository: new PrismaRideRequestResponseRepository(db as unknown as PrismaClient),
    steps,
  };
}

test("a Community response takes the Request lock, then the Community membership lock, before deciding the audience", async () => {
  const { repository, steps } = createRepository({ eligible: true, audienceScope: "COMMUNITY" });
  await repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.deepEqual(steps, [
    "lock-request",
    "read-audience",
    "lock-membership",
    "audience-decision",
    "create",
  ]);
});

test("a driver whose membership no longer matches the audience cannot save a response", async () => {
  const { repository, steps } = createRepository({ eligible: false, audienceScope: "COMMUNITY" });
  await assert.rejects(
    repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" }),
    { code: "RIDE_REQUEST_RESPONSE_FORBIDDEN" },
  );
  assert.equal(steps.includes("create"), false);
});

test("a Global Request skips the Community audience decision", async () => {
  const { repository, steps } = createRepository({ eligible: false, audienceScope: "GLOBAL" });
  await repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.deepEqual(steps, ["lock-request", "create"]);
});

test("selecting a driver rechecks Community membership under the lock and refuses a driver who left", async () => {
  const accept = {
    rideRequestId: "request-1",
    responseId: "response-1",
    requesterUserId: "requester-1",
    decision: "ACCEPTED",
  } as const;
  const eligible = createRepository({ eligible: true, audienceScope: "COMMUNITY" });
  await eligible.repository.decide(accept);
  assert.deepEqual(eligible.steps.slice(0, 4), [
    "lock-request",
    "read-audience",
    "lock-membership",
    "audience-decision",
  ]);
  assert.equal(eligible.steps.includes("select-driver"), true);

  const left = createRepository({ eligible: false, audienceScope: "COMMUNITY" });
  await assert.rejects(left.repository.decide(accept), {
    code: "RIDE_REQUEST_RESPONSE_NOT_AVAILABLE",
  });
  assert.equal(left.steps.includes("select-driver"), false);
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

test("a Request that expires while the Community lock waits cannot take a reply or a selection", async () => {
  const waited = {
    eligible: true,
    audienceScope: "COMMUNITY",
    expiresInMs: 40,
    membershipWaitMs: 120,
  } as const;

  const reply = createRepository(waited);
  await assert.rejects(
    reply.repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" }),
    {
      code: "RIDE_REQUEST_NOT_MUTABLE",
    },
  );
  assert.equal(reply.steps.includes("create"), false);

  const selection = createRepository(waited);
  await assert.rejects(
    selection.repository.decide({
      rideRequestId: "request-1",
      responseId: "response-1",
      requesterUserId: "requester-1",
      decision: "ACCEPTED",
    }),
    { code: "RIDE_REQUEST_NOT_MUTABLE" },
  );
  assert.equal(selection.steps.includes("select-driver"), false);

  // The same wait on a Request that stays open still completes.
  const open = createRepository({ ...waited, expiresInMs: 3_600_000 });
  await open.repository.submit({ rideRequestId: "request-1", driverUserId: "driver-1" });
  assert.equal(open.steps.includes("create"), true);
});
