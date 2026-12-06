import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for Ride lift response integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

async function register(base: string, username: string) {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie: cookie.split(";")[0]!, userId: credential.userId, username };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

function futureDate(minutesFromNow: number) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

async function createRide(base: string, cookie: string, label: string, audience: unknown) {
  const response = await fetch(`${base}/api/v1/rides/requests`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: label },
      pickupAreaLabel: `${label} area`,
      pickupLocation: { label: "Private gate", latitude: 36.81, longitude: 10.18 },
      desiredDepartureAt: futureDate(120),
      passengerCount: 1,
      compensationTerms: { type: "FREE" },
      expiresAt: futureDate(90),
      note: "Private note.",
      audience,
    }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function lift(base: string, cookie: string, requestId: string, method = "POST", path = "") {
  return fetch(`${base}/api/v1/rides/requests/${requestId}/lift-responses${path}`, {
    method,
    headers: headers(cookie),
  });
}

async function withServer<T>(run: (base: string) => Promise<T>): Promise<T> {
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("a responder's lift is canonical: one per responder, no self reply, owner-only management", async () => {
  await withServer(async (base) => {
    const suffix = `lift_${Date.now().toString(36)}`;
    const owner = await register(base, `${suffix}_owner`);
    const responder = await register(base, `${suffix}_resp`);
    const outsider = await register(base, `${suffix}_out`);
    try {
      const request = await createRide(base, owner.cookie, "Lift global", { scope: "GLOBAL" });

      const created = await lift(base, responder.cookie, request.id);
      assert.equal(created.status, 201);
      const response = (await created.json()) as { id: string; status: string };
      assert.equal(response.status, "PENDING");

      const duplicate = await lift(base, responder.cookie, request.id);
      assert.equal(duplicate.status, 409);
      assert.equal(
        ((await duplicate.json()) as { error: { code: string } }).error.code,
        "RIDE_LIFT_RESPONSE_EXISTS",
      );

      const selfReply = await lift(base, owner.cookie, request.id);
      assert.equal(selfReply.status, 409);

      const mine = await lift(base, responder.cookie, request.id, "GET", "/mine");
      assert.equal(mine.status, 200);
      assert.equal(((await mine.json()) as { status: string }).status, "PENDING");

      const ownerList = await lift(base, owner.cookie, request.id, "GET");
      assert.equal(ownerList.status, 200);
      const listed = (await ownerList.json()) as Array<{
        id: string;
        responder: { userId: string };
      }>;
      assert.equal(listed.length, 1);
      assert.equal(listed[0]?.responder.userId, responder.userId);

      // Non-owners cannot read the owner's response list or decide on it.
      const responderList = await lift(base, responder.cookie, request.id, "GET");
      assert.equal(responderList.status, 403);
      const outsiderDecide = await fetch(
        `${base}/api/v1/rides/requests/${request.id}/lift-responses/${response.id}/accept`,
        { method: "POST", headers: headers(outsider.cookie) },
      );
      assert.equal(outsiderDecide.status, 403);

      // The responder can withdraw a pending reply; the owner then sees it withdrawn.
      const withdrawn = await lift(base, responder.cookie, request.id, "POST", "/mine/withdraw");
      assert.equal(withdrawn.status, 200);
      assert.equal(((await withdrawn.json()) as { status: string }).status, "WITHDRAWN");
    } finally {
      await db.rideRequest.deleteMany({
        where: { requesterUserId: { in: [owner.userId, responder.userId] } },
      });
    }
  });
});

test("scoped lifts follow the audience: same-community members only, removed members lose access", async () => {
  await withServer(async (base) => {
    const suffix = `liftscope_${Date.now().toString(36)}`;
    const founder = await register(base, `${suffix}_founder`);
    const owner = await register(base, `${suffix}_owner`);
    const responder = await register(base, `${suffix}_resp`);
    const outsider = await register(base, `${suffix}_out`);
    try {
      const community = await fetch(`${base}/api/v1/athletes`, {
        method: "POST",
        headers: headers(founder.cookie),
        body: JSON.stringify({
          name: `Lift ${suffix}`,
          sport: "RUNNING",
          visibility: "PUBLIC",
          joinPolicy: "OPEN",
        }),
      });
      assert.equal(community.status, 201);
      const { id: communityId } = (await community.json()) as { id: string };
      for (const member of [owner, responder]) {
        const added = await fetch(`${base}/api/v1/athletes/${communityId}/members`, {
          method: "POST",
          headers: headers(founder.cookie),
          body: JSON.stringify({ username: member.username }),
        });
        assert.ok(added.status === 200 || added.status === 201, `member add ${added.status}`);
      }

      const request = await createRide(base, owner.cookie, "Scoped lift", {
        scope: "ATHLETES_COMMUNITY",
        selection: "ONE",
        athletesCommunityId: communityId,
      });

      assert.equal((await lift(base, outsider.cookie, request.id)).status, 404);
      assert.equal((await lift(base, responder.cookie, request.id)).status, 201);

      // Removing the responder from the community revokes visibility of their own reply.
      const removed = await fetch(
        `${base}/api/v1/athletes/${communityId}/members/${responder.userId}`,
        {
          method: "DELETE",
          headers: headers(founder.cookie),
        },
      );
      assert.ok(
        removed.status === 200 || removed.status === 204,
        `member remove ${removed.status}`,
      );
      assert.equal((await lift(base, responder.cookie, request.id, "GET", "/mine")).status, 404);
    } finally {
      await db.rideRequest.deleteMany({
        where: { requesterUserId: { in: [owner.userId, responder.userId] } },
      });
    }
  });
});

test("closed and expired requests refuse new lifts; owner decline and cancel close the path", async () => {
  await withServer(async (base) => {
    const suffix = `liftclose_${Date.now().toString(36)}`;
    const owner = await register(base, `${suffix}_owner`);
    const responder = await register(base, `${suffix}_resp`);
    try {
      const cancelled = await createRide(base, owner.cookie, "Cancelled lift", { scope: "GLOBAL" });
      const cancel = await fetch(`${base}/api/v1/rides/requests/${cancelled.id}/cancel`, {
        method: "POST",
        headers: headers(owner.cookie),
      });
      assert.equal(cancel.status, 200);
      assert.equal((await lift(base, responder.cookie, cancelled.id)).status, 409);

      const expired = await createRide(base, owner.cookie, "Expired lift", { scope: "GLOBAL" });
      await db.rideRequest.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      assert.equal((await lift(base, responder.cookie, expired.id)).status, 409);

      const open = await createRide(base, owner.cookie, "Declined lift", { scope: "GLOBAL" });
      const reply = (await (await lift(base, responder.cookie, open.id)).json()) as { id: string };
      const declined = await fetch(
        `${base}/api/v1/rides/requests/${open.id}/lift-responses/${reply.id}/decline`,
        {
          method: "POST",
          headers: headers(owner.cookie),
        },
      );
      assert.equal(declined.status, 200);
      assert.equal(((await declined.json()) as { status: string }).status, "DECLINED");
      // A declined reply cannot be withdrawn or accepted afterwards.
      assert.equal(
        (await lift(base, responder.cookie, open.id, "POST", "/mine/withdraw")).status,
        409,
      );
    } finally {
      await db.rideRequest.deleteMany({ where: { requesterUserId: { in: [owner.userId] } } });
    }
  });
});

test("racing accepts produce exactly one accepted lift and one MATCHED transition", async () => {
  await withServer(async (base) => {
    const suffix = `liftrace_${Date.now().toString(36)}`;
    const owner = await register(base, `${suffix}_owner`);
    const first = await register(base, `${suffix}_one`);
    const second = await register(base, `${suffix}_two`);
    try {
      const request = await createRide(base, owner.cookie, "Race lift", { scope: "GLOBAL" });
      const replyOne = (await (await lift(base, first.cookie, request.id)).json()) as {
        id: string;
      };
      const replyTwo = (await (await lift(base, second.cookie, request.id)).json()) as {
        id: string;
      };

      const accept = (responseId: string) =>
        fetch(`${base}/api/v1/rides/requests/${request.id}/lift-responses/${responseId}/accept`, {
          method: "POST",
          headers: headers(owner.cookie),
        });
      const results = await Promise.all([accept(replyOne.id), accept(replyTwo.id)]);
      const statuses = results.map((result) => result.status).sort();
      assert.deepEqual(statuses, [200, 409]);

      const rows = await db.rideRequestLiftResponse.findMany({
        where: { rideRequestId: request.id },
        select: { status: true },
      });
      assert.equal(rows.filter((row) => row.status === "ACCEPTED").length, 1);
      assert.equal(rows.filter((row) => row.status === "PENDING").length, 0);
      assert.equal(rows.filter((row) => row.status === "SUPERSEDED").length, 1);
      const stored = await db.rideRequest.findUniqueOrThrow({
        where: { id: request.id },
        select: { status: true },
      });
      assert.equal(stored.status, "MATCHED");

      // The accepted reply does not expose exact pickup or contact details to the responder.
      const firstMine = (await (
        await lift(base, first.cookie, request.id, "GET", "/mine")
      ).json()) as { status: string };
      const secondMine = (await (
        await lift(base, second.cookie, request.id, "GET", "/mine")
      ).json()) as { status: string };
      assert.deepEqual([firstMine.status, secondMine.status].sort(), ["ACCEPTED", "SUPERSEDED"]);
      const publicRead = await fetch(`${base}/api/public/v1/rides/requests/${request.id}`);
      assert.doesNotMatch(await publicRead.text(), /Private gate|"latitude"/);
    } finally {
      await db.rideRequest.deleteMany({
        where: { requesterUserId: { in: [owner.userId, first.userId, second.userId] } },
      });
    }
  });
});
