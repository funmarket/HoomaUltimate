import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideRequestResponseRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-request-response.repository.js";

type Step = string;

/** A transaction double that records the order of the Request lock, Community lock and audience read. */
function createRepository(options: { eligible: boolean; audienceScope: "GLOBAL" | "COMMUNITY" }) {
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
            expiresAt: new Date(Date.now() + 60_000),
            audienceScope: options.audienceScope,
            matchDayLeg: "TO_GAME",
            endpointPolicy: null,
          },
        ];
      }
      assert.match(text, /FROM "CommunityMembership"/);
      assert.match(text, /FOR SHARE OF m/);
      steps.push("lock-membership");
      return [];
    },
    rideRequestCommunityAudience: {
      findMany: async () => {
        steps.push("read-audience");
        return [{ communityId: "community-1" }];
      },
    },
    rideRequest: {
      findFirst: async () => {
        steps.push("audience-decision");
        return options.eligible ? { id: "request-1" } : null;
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
