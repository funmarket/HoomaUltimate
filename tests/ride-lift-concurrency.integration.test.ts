import assert from "node:assert/strict";
import test from "node:test";
import { expireDueRides } from "../apps/worker/src/rides/ride-expiry.js";
import {
  addAthletesMember,
  call,
  createAthletesCommunity,
  createRide,
  db,
  errorCode,
  holdLocks,
  register,
  waitForBlocked,
  withServer,
  type TestUser,
} from "./support/ride-integration-fixtures.js";

type Scope = "ATHLETES" | "HOOMA";

interface Scenario {
  readonly owner: TestUser;
  readonly responder: TestUser;
  readonly outsider: TestUser;
  readonly requestId: string;
  readonly responseId: string;
  readonly audience: unknown;
  readonly otherAudience: unknown;
  readonly removeResponder: () => Promise<Response>;
  readonly userIds: string[];
}

let counter = 0;

/** Owner, responder (both active in the targeted community), outsider, one open request, one pending reply. */
async function scenario(base: string, scope: Scope | "GLOBAL"): Promise<Scenario> {
  const tag = `liftc${Date.now().toString(36)}${counter++}`;
  const founder = await register(base, `${tag}_f`);
  const owner = scope === "HOOMA" ? founder : await register(base, `${tag}_o`);
  const responder = await register(base, `${tag}_r`);
  const outsider = await register(base, `${tag}_x`);
  let audience: unknown = { scope: "GLOBAL" };
  let otherAudience: unknown = { scope: "GLOBAL" };
  let removeResponder = async () => new Response(null, { status: 204 });

  if (scope === "ATHLETES") {
    const id = await createAthletesCommunity(base, founder, `Lift ${tag} A`);
    const other = await createAthletesCommunity(base, founder, `Lift ${tag} B`);
    for (const member of [owner, responder]) await addAthletesMember(base, founder, id, member);
    await addAthletesMember(base, founder, other, owner);
    audience = { scope: "ATHLETES_COMMUNITY", selection: "ONE", athletesCommunityId: id };
    otherAudience = { scope: "ATHLETES_COMMUNITY", selection: "ONE", athletesCommunityId: other };
    removeResponder = () =>
      call(base, founder, `/api/v1/athletes/${id}/members/${responder.userId}`, "DELETE");
  } else if (scope === "HOOMA") {
    const created = await call(base, founder, "/api/v1/communities", "POST", {
      name: `Lift ${tag}`,
      visibility: "PUBLIC",
    });
    assert.equal(created.status, 201);
    const { id } = (await created.json()) as { id: string };
    assert.equal(
      (await call(base, responder, `/api/v1/communities/${id}/join`, "POST")).status,
      201,
    );
    audience = { scope: "COMMUNITY", selection: "ONE", communityId: id };
    removeResponder = () =>
      call(base, founder, `/api/v1/communities/${id}/members/${responder.userId}`, "DELETE");
  }

  const request = await createRide(base, owner, `Lift ${tag}`, audience);
  const reply = await call(
    base,
    responder,
    `/api/v1/rides/requests/${request.id}/lift-responses`,
    "POST",
  );
  assert.equal(reply.status, 201);
  const { id: responseId } = (await reply.json()) as { id: string };
  return {
    owner,
    responder,
    outsider,
    requestId: request.id,
    responseId,
    audience,
    otherAudience,
    removeResponder,
    userIds: [founder.userId, owner.userId],
  };
}

const lift = (s: Scenario, base: string, user: TestUser, suffix: string, method = "POST") =>
  call(base, user, `/api/v1/rides/requests/${s.requestId}/lift-responses${suffix}`, method);
const decide = (s: Scenario, base: string, action: "accept" | "decline") =>
  lift(s, base, s.owner, `/${s.responseId}/${action}`);

async function persisted(s: Scenario) {
  const [response, request] = await Promise.all([
    db.rideRequestLiftResponse.findUniqueOrThrow({
      where: { id: s.responseId },
      select: { status: true, resolvedAt: true },
    }),
    db.rideRequest.findUniqueOrThrow({ where: { id: s.requestId }, select: { status: true } }),
  ]);
  return { response: response.status, request: request.status, resolvedAt: response.resolvedAt };
}

const cleanup = (s: Scenario) =>
  db.rideRequest.deleteMany({ where: { requesterUserId: { in: s.userIds } } });

test("accept racing a withdrawal cannot overwrite it; decline racing a withdrawal cannot either", async () => {
  await withServer(async (base) => {
    for (const action of ["accept", "decline"] as const) {
      const s = await scenario(base, "GLOBAL");
      try {
        // The withdrawal is written but uncommitted while the owner's decision reaches the row.
        const held = await holdLocks(async (tx) => {
          await tx.$executeRaw`UPDATE "RideRequestLiftResponse" SET status = 'WITHDRAWN', "resolvedAt" = now() WHERE id = ${s.responseId}`;
        });
        const decision = decide(s, base, action);
        await waitForBlocked(1);
        await held.release();
        const result = await decision;
        assert.equal(result.status, 409);
        assert.equal(await errorCode(result), "RIDE_LIFT_RESPONSE_NOT_PENDING");
        assert.deepEqual(
          { response: (await persisted(s)).response, request: (await persisted(s)).request },
          { response: "WITHDRAWN", request: "OPEN" },
        );
      } finally {
        await cleanup(s);
      }
    }
  });
});

test("a resolved reply cannot be withdrawn, re-decided or turned into a second acceptance", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "GLOBAL");
    try {
      assert.equal((await decide(s, base, "accept")).status, 200);
      for (const result of [
        await lift(s, base, s.responder, "/mine/withdraw"),
        await decide(s, base, "decline"),
        await decide(s, base, "accept"),
      ]) {
        assert.equal(result.status, 409);
        assert.equal(await errorCode(result), "RIDE_LIFT_RESPONSE_NOT_PENDING");
      }
      assert.deepEqual(
        { response: (await persisted(s)).response, request: (await persisted(s)).request },
        { response: "ACCEPTED", request: "MATCHED" },
      );
    } finally {
      await cleanup(s);
    }
  });
});

test("a new reply racing a cancel or a manual match is refused and persists nothing", async () => {
  await withServer(async (base) => {
    for (const closed of ["CANCELLED", "MATCHED"] as const) {
      const s = await scenario(base, "GLOBAL");
      const late = await register(
        base,
        `late${closed.toLowerCase()}${Date.now().toString(36)}${counter++}`,
      );
      try {
        const held = await holdLocks(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RideRequest" WHERE id = ${s.requestId} FOR UPDATE`;
          await tx.$executeRaw`UPDATE "RideRequest" SET status = ${closed}::"RideRequestStatus" WHERE id = ${s.requestId}`;
        });
        const reply = lift(s, base, late, "");
        await waitForBlocked(1);
        await held.release();
        const result = await reply;
        assert.equal(result.status, 409);
        assert.equal(await errorCode(result), "RIDE_REQUEST_NOT_MUTABLE");
        assert.equal(
          await db.rideRequestLiftResponse.count({
            where: { rideRequestId: s.requestId, responderUserId: late.userId },
          }),
          0,
        );
      } finally {
        await cleanup(s);
      }
    }
  });
});

test("an accept racing a manual match or cancel does not invent an accepted driver", async () => {
  await withServer(async (base) => {
    for (const closed of ["MATCHED", "CANCELLED"] as const) {
      const s = await scenario(base, "GLOBAL");
      try {
        const held = await holdLocks(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RideRequest" WHERE id = ${s.requestId} FOR UPDATE`;
          await tx.$executeRaw`UPDATE "RideRequest" SET status = ${closed}::"RideRequestStatus" WHERE id = ${s.requestId}`;
        });
        const accept = decide(s, base, "accept");
        await waitForBlocked(1);
        await held.release();
        const result = await accept;
        assert.equal(result.status, 409);
        assert.equal(
          await errorCode(result),
          closed === "MATCHED" ? "RIDE_LIFT_REQUEST_ALREADY_MATCHED" : "RIDE_REQUEST_NOT_MUTABLE",
        );
        assert.equal((await persisted(s)).response, "PENDING");
        assert.equal(
          await db.rideRequestLiftResponse.count({
            where: { rideRequestId: s.requestId, status: "ACCEPTED" },
          }),
          0,
        );
      } finally {
        await cleanup(s);
      }
    }
  });
});

test("the real manual Mark matched and Cancel close waiting replies without an accepted driver", async () => {
  await withServer(async (base) => {
    for (const path of ["match", "cancel"] as const) {
      const s = await scenario(base, "GLOBAL");
      try {
        assert.equal(
          (await call(base, s.owner, `/api/v1/rides/requests/${s.requestId}/${path}`, "POST"))
            .status,
          200,
        );
        assert.equal((await persisted(s)).response, "SUPERSEDED");
        assert.equal((await decide(s, base, "accept")).status, 409);
        assert.equal(
          await db.rideRequestLiftResponse.count({
            where: { rideRequestId: s.requestId, status: "ACCEPTED" },
          }),
          0,
        );
      } finally {
        await cleanup(s);
      }
    }
  });
});

test("expiry while a reply waits: accept is refused, and the worker closes the reply", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "GLOBAL");
    try {
      await db.rideRequest.update({
        where: { id: s.requestId },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const result = await decide(s, base, "accept");
      assert.equal(result.status, 409);
      assert.equal(await errorCode(result), "RIDE_REQUEST_NOT_MUTABLE");
      assert.equal((await persisted(s)).response, "PENDING");
      await expireDueRides(db, new Date());
      assert.deepEqual(
        { response: (await persisted(s)).response, request: (await persisted(s)).request },
        { response: "SUPERSEDED", request: "EXPIRED" },
      );
    } finally {
      await cleanup(s);
    }
  });
});

/**
 * Holds a row lock while real time passes the request deadline, then releases it. The request is
 * still OPEN when the lock is released: no expiry worker runs, so only the write's own clock check
 * can refuse it.
 */
async function holdThroughDeadline(
  requestId: string,
  lock: (tx: Parameters<Parameters<typeof holdLocks>[0]>[0]) => Promise<void>,
  writer: () => Promise<Response>,
) {
  const deadline = new Date(Date.now() + 2_500);
  await db.rideRequest.update({ where: { id: requestId }, data: { expiresAt: deadline } });
  const held = await holdLocks(lock);
  // The write starts while the request is still open and unexpired, then blocks on the lock.
  const pending = writer();
  await waitForBlocked(1);
  assert.ok(Date.now() < deadline.getTime(), "writer must have started before the deadline");
  await new Promise((resolve) => setTimeout(resolve, deadline.getTime() - Date.now() + 200));
  await held.release();
  return pending;
}

test("a reply that waits on the request row through the deadline is refused and persists nothing", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "GLOBAL");
    const late = await register(base, `lateexp${Date.now().toString(36)}${counter++}`);
    try {
      const result = await holdThroughDeadline(
        s.requestId,
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RideRequest" WHERE id = ${s.requestId} FOR UPDATE`;
        },
        () => lift(s, base, late, ""),
      );
      assert.equal(result.status, 409);
      assert.equal(await errorCode(result), "RIDE_REQUEST_NOT_MUTABLE");
      assert.equal(
        await db.rideRequestLiftResponse.count({
          where: { rideRequestId: s.requestId, responderUserId: late.userId },
        }),
        0,
      );
      assert.deepEqual(
        { response: (await persisted(s)).response, request: (await persisted(s)).request },
        { response: "PENDING", request: "OPEN" },
      );
    } finally {
      await cleanup(s);
    }
  });
});

test("an accept that waits on the reply row through the deadline is refused and changes nothing", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "GLOBAL");
    const other = await register(base, `othrep${Date.now().toString(36)}${counter++}`);
    try {
      const otherReply = await lift(s, base, other, "");
      assert.equal(otherReply.status, 201);
      const { id: otherId } = (await otherReply.json()) as { id: string };
      // The request row is free, so the accept passes the request and audience checks and then
      // blocks on the candidate reply row, which another writer holds past the deadline.
      const result = await holdThroughDeadline(
        s.requestId,
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RideRequestLiftResponse" WHERE id = ${s.responseId} FOR UPDATE`;
        },
        () => decide(s, base, "accept"),
      );
      assert.equal(result.status, 409);
      assert.equal(await errorCode(result), "RIDE_REQUEST_NOT_MUTABLE");
      const state = await persisted(s);
      assert.deepEqual(
        { response: state.response, request: state.request, resolvedAt: state.resolvedAt },
        { response: "PENDING", request: "OPEN", resolvedAt: null },
      );
      const untouched = await db.rideRequestLiftResponse.findUniqueOrThrow({
        where: { id: otherId },
        select: { status: true, resolvedAt: true },
      });
      assert.deepEqual(untouched, { status: "PENDING", resolvedAt: null });
      assert.equal(
        await db.rideRequestLiftResponse.count({
          where: { rideRequestId: s.requestId, status: { not: "PENDING" } },
        }),
        0,
      );
    } finally {
      await cleanup(s);
    }
  });
});

test("an audience edit that excludes the responder wins over a waiting accept", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "ATHLETES");
    try {
      const held = await holdLocks(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "RideRequest" WHERE id = ${s.requestId} FOR UPDATE`;
      });
      // The real audience writer queues on the request lock first, then the accept queues behind it.
      const edit = call(base, s.owner, `/api/v1/rides/requests/${s.requestId}`, "PATCH", {
        audience: s.otherAudience,
      });
      await waitForBlocked(1);
      const accept = decide(s, base, "accept");
      await waitForBlocked(2);
      await held.release();
      assert.equal((await edit).status, 200);
      const result = await accept;
      assert.equal(result.status, 409);
      assert.equal(await errorCode(result), "RIDE_LIFT_RESPONDER_UNAVAILABLE");
      assert.deepEqual(
        { response: (await persisted(s)).response, request: (await persisted(s)).request },
        { response: "PENDING", request: "OPEN" },
      );
    } finally {
      await cleanup(s);
    }
  });
});

for (const scope of ["ATHLETES", "HOOMA"] as const) {
  test(`${scope}: a removal committed before the accept denies it; a removal during the accept waits for it`, async () => {
    await withServer(async (base) => {
      // Removal first: the accept re-checks the responder's live membership at commit time.
      const before = await scenario(base, scope);
      try {
        assert.equal((await before.removeResponder()).status, 200);
        const denied = await decide(before, base, "accept");
        assert.equal(denied.status, 409);
        assert.equal(await errorCode(denied), "RIDE_LIFT_RESPONDER_UNAVAILABLE");
        assert.deepEqual(
          {
            response: (await persisted(before)).response,
            request: (await persisted(before)).request,
          },
          { response: "PENDING", request: "OPEN" },
        );
      } finally {
        await cleanup(before);
      }

      // Removal during the accept: the accept has passed its eligibility check and holds the
      // membership rows share-locked while it waits on the reply row, so the removal must queue.
      const during = await scenario(base, scope);
      try {
        const held = await holdLocks(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RideRequestLiftResponse" WHERE id = ${during.responseId} FOR UPDATE`;
        });
        const accept = decide(during, base, "accept");
        await waitForBlocked(1);
        const removal = during.removeResponder();
        await waitForBlocked(2);
        await held.release();
        assert.equal((await accept).status, 200);
        assert.equal((await removal).status, 200);
        const state = await persisted(during);
        assert.deepEqual(
          { response: state.response, request: state.request },
          { response: "ACCEPTED", request: "MATCHED" },
        );
        const left = await (scope === "ATHLETES"
          ? db.athletesMembership.findFirstOrThrow({
              where: { userId: during.responder.userId, leftAt: { not: null } },
              select: { leftAt: true },
            })
          : db.communityMembership.findFirstOrThrow({
              where: { userId: during.responder.userId, leftAt: { not: null } },
              select: { leftAt: true },
            }));
        // Queuing is proven by waitForBlocked(2) above; leftAt is an application-side timestamp
        // taken when the removal request arrived, so it is not an ordering witness.
        assert.ok(left.leftAt, "the queued removal applied after the accept committed");
      } finally {
        await cleanup(during);
      }
    });
  });
}

test("the responder's private receipt survives MATCHED and reload, and is denied to everyone else", async () => {
  await withServer(async (base) => {
    const s = await scenario(base, "ATHLETES");
    try {
      assert.equal((await decide(s, base, "accept")).status, 200);
      const receiptPath = `/api/v1/rides/requests/${s.requestId}/lift-responses/mine/receipt`;

      const receipt = await call(base, s.responder, receiptPath);
      assert.equal(receipt.status, 200);
      assert.equal(receipt.headers.get("cache-control"), "private, no-store");
      const body = await receipt.text();
      const parsed = JSON.parse(body) as {
        status: string;
        request: { status: string; pickupAreaLabel: string };
      };
      assert.equal(parsed.status, "ACCEPTED");
      assert.equal(parsed.request.status, "MATCHED");
      // Minimal safe context only: no exact pickup, GPS, contact details or private note.
      assert.doesNotMatch(body, /Private gate|latitude|longitude|Private note|phone|email/i);

      const list = (await (
        await call(base, s.responder, "/api/v1/rides/lift-responses/mine")
      ).json()) as Array<{ rideRequestId: string }>;
      assert.deepEqual(
        list.map((item) => item.rideRequestId),
        [s.requestId],
      );

      assert.equal((await call(base, null, receiptPath)).status, 401);
      assert.equal((await call(base, s.outsider, receiptPath)).status, 404);
      assert.deepEqual(
        await (await call(base, s.outsider, "/api/v1/rides/lift-responses/mine")).json(),
        [],
      );
      assert.equal((await call(base, s.owner, receiptPath)).status, 404);

      // Public discovery stays closed for a matched request.
      assert.equal(
        (await call(base, null, `/api/public/v1/rides/requests/${s.requestId}`)).status,
        404,
      );

      // A removed scoped member loses the receipt and its My Rides entry.
      assert.equal((await s.removeResponder()).status, 200);
      assert.equal((await call(base, s.responder, receiptPath)).status, 404);
      assert.deepEqual(
        await (await call(base, s.responder, "/api/v1/rides/lift-responses/mine")).json(),
        [],
      );
    } finally {
      await cleanup(s);
    }
  });
});
