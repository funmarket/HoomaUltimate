import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient, PrismaClient, Prisma } from "@hooma/database";
import { WHISTLE_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/whistle";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createWhistleNotificationHandler } from "../apps/worker/src/notifications/whistle-notification.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";

if (!process.env.DATABASE_URL || !process.env.REDIS_URL)
  throw new Error("Disposable PostgreSQL and Redis required");
const db = getDatabaseClient();
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});

async function fixture() {
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const prefix = `wn${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
  const userIds: string[] = [];
  const requestIds: string[] = [];
  let communityId: string | undefined;
  async function call(path: string, cookie: string, body?: unknown) {
    return fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async function register(name: string) {
    const username = `${prefix}_${name}`;
    const response = await call("/api/public/v1/auth/register", "", {
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: name,
    });
    assert.equal(response.status, 201, await response.clone().text());
    const cookie = response.headers.get("set-cookie")!;
    const credential = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    userIds.push(credential.userId);
    return { id: credential.userId, cookie };
  }
  const owner = await register("owner");
  const a = await register("drivera");
  const b = await register("driverb");
  const unrelated = await register("member");
  const outsider = await register("outsider");
  for (const driver of [a, b, unrelated, outsider]) await seedDriverCard(db, driver.id);
  const community = await call("/api/v1/communities", owner.cookie, {
    name: `${prefix} community`,
  });
  assert.equal(community.status, 201, await community.clone().text());
  communityId = ((await community.json()) as { id: string }).id;
  for (const user of [a, b, unrelated])
    assert.equal(
      (await call(`/api/v1/communities/${communityId}/join`, user.cookie, {})).status,
      201,
    );
  const now = Date.now();
  const request = await call("/api/v1/rides/requests", owner.cookie, {
    context: "GENERAL",
    endpointPolicy: "CURRENT_LOCATION_PICKUP",
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Test public gate",
      latitude: 36.8,
      longitude: 10.2,
    },
    pickupAreaLabel: "Public area",
    pickupLocation: { label: "Private pickup fixture", latitude: 36.81, longitude: 10.21 },
    desiredDepartureAt: new Date(now + 90 * 60000).toISOString(),
    expiresAt: new Date(now + 45 * 60000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    audience: { scope: "COMMUNITY", selection: "ALL_CURRENT" },
  });
  assert.equal(request.status, 201, await request.clone().text());
  const requestId = ((await request.json()) as { id: string }).id;
  requestIds.push(requestId);
  async function post(
    user: typeof owner,
    contextType: string,
    contextId: string,
    body: string,
    notificationId?: string,
  ) {
    const response = await call(
      `/api/v1/whistles/contexts/${contextType}/${contextId}`,
      user.cookie,
      { body, notificationId },
    );
    assert.equal(response.status, 201, await response.clone().text());
    return ((await response.json()) as { whistle: { id: string } }).whistle.id;
  }
  const intent = (id: string) =>
    db.outboxEvent.findFirstOrThrow({
      where: {
        topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
        payload: { path: ["whistleId"], equals: id },
      },
    });
  const notices = (id: string) =>
    db.userNotification.findMany({ where: { whistleId: id }, orderBy: { recipientUserId: "asc" } });
  return {
    db,
    container,
    owner,
    a,
    b,
    unrelated,
    outsider,
    requestId,
    communityId,
    call,
    post,
    intent,
    notices,
    userIds,
    prefix,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.outboxEvent
        .deleteMany({
          where: {
            topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
            payload: { path: ["actorUserId"], string_starts_with: prefix },
          },
        })
        .catch(() => undefined);
      const messages = await db.whistleMetadata.findMany({
        where: { authorUserId: { in: userIds } },
        select: { id: true },
      });
      for (const { id } of messages)
        await db.outboxEvent.deleteMany({
          where: {
            topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
            payload: { path: ["whistleId"], equals: id },
          },
        });
      await db.rideRequest.deleteMany({ where: { id: { in: requestIds } } });
      if (communityId) await db.community.delete({ where: { id: communityId } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    },
  };
}

test("Ride notices fan out only to participating eligible drivers and bind exact private selection through HTTP", async () => {
  const f = await fixture();
  const deliver = createWhistleNotificationHandler(db);
  try {
    const driverMessage = await f.post(f.a, "RIDE", f.requestId, "Can you meet at the gate?");
    await deliver(await f.intent(driverMessage));
    const [ownerNotice] = await f.notices(driverMessage);
    assert.equal(ownerNotice?.recipientUserId, f.owner.id);
    const ownerReply = await f.post(
      f.owner,
      "RIDE",
      f.requestId,
      "Yes, meet at the gate",
      ownerNotice!.id,
    );
    const ownerIntent = await f.intent(ownerReply);
    assert.doesNotMatch(
      JSON.stringify(ownerIntent.payload),
      /Yes, meet|latitude|longitude|Private pickup/,
    );
    await deliver(ownerIntent);
    const [driverNotice] = await f.notices(ownerReply);
    assert.deepEqual(
      (await f.notices(ownerReply)).map((n) => n.recipientUserId),
      [f.a.id],
    );
    const readAt = new Date();
    await db.userNotification.update({ where: { id: driverNotice!.id }, data: { readAt } });
    await deliver(ownerIntent);
    assert.equal(
      (
        await db.userNotification.findUniqueOrThrow({ where: { id: driverNotice!.id } })
      ).readAt!.getTime(),
      readAt.getTime(),
    );
    const action = await f.call(
      `/api/v1/notifications/${driverNotice!.id}/whistle-action`,
      f.a.cookie,
    );
    assert.equal(action.status, 200);
    assert.deepEqual(((await action.json()) as { conversation: unknown }).conversation, {
      kind: "RIDE",
      contextId: f.requestId,
    });
    assert.equal(
      (await f.call(`/api/v1/notifications/${driverNotice!.id}/whistle`, f.b.cookie)).status,
      404,
    );
    const board = await f.container.whistleService.listBoard(f.owner.id, { category: "drive" });
    assert.equal(board.items.find((row) => row.activityId === ownerReply)?.canReply, true);
    const pending = await f.post(f.owner, "RIDE", f.requestId, "Still at the gate");
    await db.communityMembership.updateMany({
      where: { communityId: f.communityId, userId: f.a.id },
      data: { leftAt: new Date() },
    });
    await deliver(await f.intent(pending));
    assert.equal((await f.notices(pending)).length, 0);
    assert.equal(
      (await f.call(`/api/v1/notifications/${driverNotice!.id}/whistle-action`, f.a.cookie)).status,
      404,
    );
    assert.equal(
      (await f.call(`/api/v1/communities/${f.communityId}/join`, f.a.cookie, {})).status,
      201,
    );

    const responseA = await f.call(
      `/api/v1/rides/requests/${f.requestId}/responses`,
      f.a.cookie,
      {},
    );
    const responseB = await f.call(
      `/api/v1/rides/requests/${f.requestId}/responses`,
      f.b.cookie,
      {},
    );
    assert.equal(responseA.status, 201);
    assert.equal(responseB.status, 201);
    const a = (await responseA.json()) as { id: string };
    const b = (await responseB.json()) as { id: string };
    assert.equal(
      (
        await f.call(
          `/api/v1/rides/requests/${f.requestId}/responses/${a.id}/accept`,
          f.owner.cookie,
          {},
        )
      ).status,
      200,
    );
    const privateA = await f.post(f.owner, "RIDE_REQUEST_RESPONSE", a.id, "Private selection A");
    await deliver(await f.intent(privateA));
    const [privateNotice] = await f.notices(privateA);
    assert.equal(privateNotice?.recipientUserId, f.a.id);
    const privateAction = await f.call(
      `/api/v1/notifications/${privateNotice!.id}/whistle-action`,
      f.a.cookie,
    );
    assert.equal(privateAction.status, 200);
    assert.deepEqual(((await privateAction.json()) as { conversation: unknown }).conversation, {
      kind: "RIDE_REQUEST_RESPONSE",
      contextId: a.id,
    });
    const reply = await f.post(
      f.a,
      "RIDE_REQUEST_RESPONSE",
      a.id,
      "Ready to leave",
      privateNotice!.id,
    );
    await deliver(await f.intent(reply));
    assert.deepEqual(
      (await f.notices(reply)).map((n) => n.recipientUserId),
      [f.owner.id],
    );
    const waiting = await f.post(f.owner, "RIDE_REQUEST_RESPONSE", a.id, "Waiting intent A");
    // Fixture replacement exercises revocation identity, not a new Ride transition feature.
    await db.$transaction([
      db.rideRequestDriverResponse.update({ where: { id: a.id }, data: { status: "REJECTED" } }),
      db.rideRequestDriverResponse.update({ where: { id: b.id }, data: { status: "ACCEPTED" } }),
    ]);
    await deliver(await f.intent(waiting));
    assert.equal((await f.notices(waiting)).length, 0, "old intent must not retarget B");
    assert.equal(
      (await f.call(`/api/v1/notifications/${privateNotice!.id}/whistle`, f.a.cookie)).status,
      404,
    );
    const newPrivate = await f.post(f.owner, "RIDE_REQUEST_RESPONSE", b.id, "Private selection B");
    await deliver(await f.intent(newPrivate));
    assert.deepEqual(
      (await f.notices(newPrivate)).map((n) => n.recipientUserId),
      [f.b.id],
    );
    const [newNotice] = await f.notices(newPrivate);
    const wrongContext = await f.call(
      `/api/v1/whistles/contexts/RIDE_REQUEST_RESPONSE/${a.id}`,
      f.b.cookie,
      { body: "Wrong context", notificationId: newNotice!.id },
    );
    assert.equal(wrongContext.status, 404);
    assert.equal(
      (await f.call(`/api/v1/notifications/${newNotice!.id}/whistle`, f.outsider.cookie)).status,
      404,
    );
    const withheld = await f.post(f.owner, "RIDE_REQUEST_RESPONSE", b.id, "Before closing");
    await db.rideRequest.update({ where: { id: f.requestId }, data: { status: "CANCELLED" } });
    await deliver(await f.intent(withheld));
    assert.equal((await f.notices(withheld)).length, 0);
    assert.equal(
      (await f.call(`/api/v1/notifications/${newNotice!.id}/whistle-action`, f.b.cookie)).status,
      404,
    );
  } finally {
    await f.close();
  }
});

test("public fanout is bounded, atomically resumes in the existing Outbox, and preserves read state on replay", async () => {
  const f = await fixture();
  const logged = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  const queries: string[] = [];
  logged.$on("query", (event) => queries.push(event.query));
  const deliver = createWhistleNotificationHandler(logged);
  try {
    const ids = Array.from(
      { length: 201 },
      (_, i) => `${f.prefix}_participant_${String(i).padStart(3, "0")}`,
    );
    f.userIds.push(...ids);
    await db.user.createMany({ data: ids.map((id) => ({ id })) });
    await db.communityMembership.createMany({
      data: ids.map((userId) => ({ userId, communityId: f.communityId, role: "MEMBER" as const })),
    });
    const createdAt = new Date(Date.now() - 1000);
    const expiresAt = new Date(
      Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate() + 1),
    );
    await db.whistleMetadata.createMany({
      data: ids.map((authorUserId) => ({
        id: randomUUID(),
        authorUserId,
        contextType: "RIDE" as const,
        contextId: f.requestId,
        createdAt,
        expiresAt,
      })),
    });
    const message = await f.post(f.owner, "RIDE", f.requestId, "Batch owner reply");
    const original = await f.intent(message);
    const broken = new Proxy(logged, {
      get(target, key) {
        if (key !== "$transaction") {
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        }
        return (operation: (tx: Prisma.TransactionClient) => Promise<void>) =>
          logged.$transaction((tx) =>
            operation(
              new Proxy(tx, {
                get(inner, property) {
                  if (property !== "outboxEvent") return Reflect.get(inner, property);
                  return {
                    ...inner.outboxEvent,
                    upsert: async () => {
                      throw new Error("Continuation write failed");
                    },
                  };
                },
              }),
            ),
          );
      },
    });
    await assert.rejects(
      createWhistleNotificationHandler(broken)(original),
      /Continuation write failed/,
    );
    assert.equal(
      (await f.notices(message)).length,
      0,
      "batch must roll back with its continuation",
    );
    queries.length = 0;
    await deliver(original);
    assert.equal((await f.notices(message)).length, 200);
    assert.ok(
      queries.filter((q) => /^SELECT/i.test(q.trim())).length < 20,
      "no per-candidate query loop",
    );
    const continuation = await db.outboxEvent.findFirstOrThrow({
      where: {
        id: { not: original.id },
        topic: original.topic,
        payload: { path: ["whistleId"], equals: message },
      },
    });
    await deliver(original);
    assert.equal(
      await db.outboxEvent.count({
        where: { topic: original.topic, payload: { path: ["whistleId"], equals: message } },
      }),
      2,
    );
    await deliver(continuation);
    const notices = await f.notices(message);
    assert.deepEqual(notices.map((n) => n.recipientUserId).sort(), ids.sort());
    const readAt = new Date();
    await db.userNotification.update({ where: { id: notices[0]!.id }, data: { readAt } });
    await deliver(original);
    await deliver(continuation);
    assert.equal(
      (
        await db.userNotification.findUniqueOrThrow({ where: { id: notices[0]!.id } })
      ).readAt!.getTime(),
      readAt.getTime(),
    );
    await db.communityMembership.updateMany({
      where: { userId: { in: ids.slice(0, 200) }, communityId: f.communityId },
      data: { leftAt: new Date() },
    });
    const filtered = await f.post(f.owner, "RIDE", f.requestId, "Still notify the final driver");
    const firstFiltered = await f.intent(filtered);
    await deliver(firstFiltered);
    assert.equal((await f.notices(filtered)).length, 0);
    const filteredContinuation = await db.outboxEvent.findFirstOrThrow({
      where: {
        id: { not: firstFiltered.id },
        topic: original.topic,
        payload: { path: ["whistleId"], equals: filtered },
      },
    });
    await deliver(filteredContinuation);
    assert.deepEqual(
      (await f.notices(filtered)).map((n) => n.recipientUserId),
      ids.slice(200),
    );
    await db.whistleMetadata.update({
      where: { id: message },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    await db.userNotification.deleteMany({ where: { whistleId: message } });
    await deliver(original);
    await deliver(continuation);
    assert.equal(
      (await f.notices(message)).length,
      0,
      "expired metadata must not recreate notices",
    );
  } finally {
    await logged.$disconnect();
    await f.close();
  }
});

test("Whistle timestamps, quota, history and cleanup remain UTC under a non-UTC SQL session", async () => {
  const { PrismaWhistleRepository } =
    await import("../apps/api/src/modules/whistle/infrastructure/prisma-whistle.repository.js");
  const { cleanupExpiredWhistles } = await import("../apps/worker/src/whistle/whistle-cleanup.js");
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set("connection_limit", "1");
  const zoned = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await zoned.$executeRawUnsafe("SET TIME ZONE 'Pacific/Auckland'");
  const user = await zoned.user.create({ data: {} });
  const repository = new PrismaWhistleRepository(zoned);
  const createdAt = new Date();
  const expiresAt = new Date(
    Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate() + 1),
  );
  try {
    for (let i = 0; i < 11; i++) {
      const row = await repository.createWithDailyQuota({
        id: randomUUID(),
        authorUserId: user.id,
        contextType: "COMMUNITY",
        contextId: user.id,
        createdAt,
        expiresAt,
        timeZone: "UTC",
        dailyLimit: 11,
      });
      assert.equal(row?.createdAt.getTime(), createdAt.getTime());
      assert.equal(row?.expiresAt.getTime(), expiresAt.getTime());
      assert.equal(row?.quotaUsed, i + 1);
    }
    assert.equal((await repository.quota(user.id, createdAt, "UTC")).used, 11);
    assert.equal(
      await repository.createWithDailyQuota({
        id: randomUUID(),
        authorUserId: user.id,
        contextType: "COMMUNITY",
        contextId: user.id,
        createdAt,
        expiresAt,
        timeZone: "UTC",
        dailyLimit: 11,
      }),
      null,
    );
    const first = await repository.listActive("COMMUNITY", user.id, createdAt, 2);
    const next = await repository.listActive("COMMUNITY", user.id, createdAt, 2, first.at(-1));
    assert.equal(first.length, 2);
    assert.equal(next.length, 2);
    assert.equal(new Set([...first, ...next].map((row) => row.id)).size, 4);
    await cleanupExpiredWhistles(zoned, new Date(expiresAt.getTime() - 1));
    assert.equal(await zoned.whistleMetadata.count({ where: { authorUserId: user.id } }), 11);
    await cleanupExpiredWhistles(zoned, expiresAt);
    assert.equal(await zoned.whistleMetadata.count({ where: { authorUserId: user.id } }), 0);
  } finally {
    await zoned.user.delete({ where: { id: user.id } });
    await zoned.$disconnect();
  }
});
