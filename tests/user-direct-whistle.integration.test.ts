import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient, Prisma, type PrismaClient } from "@hooma/database";
import {
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  type WhistleBoardPage,
} from "@hooma/contracts/whistle";
import { MODERATION_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/moderation-notification";
import { PrismaIdentityAdminRepository } from "../apps/api/src/modules/identity/infrastructure/prisma-identity-admin.repository.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaWhistleRepository } from "../apps/api/src/modules/whistle/infrastructure/prisma-whistle.repository.js";
import { PrismaNotificationDeliveryRepository } from "../apps/api/src/modules/notifications/infrastructure/prisma-notification-delivery.repository.js";
import { cleanupExpiredWhistles } from "../apps/worker/src/whistle/whistle-cleanup.js";
import { createWhistleNotificationHandler } from "../apps/worker/src/notifications/whistle-notification.js";
import { createModerationNotificationHandler } from "../apps/worker/src/notifications/moderation-notification.js";
import { OutboxRunner } from "../apps/worker/src/outbox/outbox.runner.js";
import { OutboxRepository } from "../apps/worker/src/outbox/outbox.repository.js";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for User Whistle integration tests");
}
if (!redisUrl) {
  throw new Error("REDIS_URL is required for User Whistle integration tests");
}

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

function encodeRedis(parts: readonly string[]): string {
  return `*${parts.length}\r\n${parts
    .map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`)
    .join("")}`;
}

async function redisCommand(parts: readonly string[]): Promise<string | number | null> {
  const url = new URL(redisUrl!);
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({
      host: url.hostname,
      port: Number(url.port || 6379),
    });
    let buffer = Buffer.alloc(0);
    socket.once("error", reject);
    socket.once("connect", () => socket.write(encodeRedis(parts)));
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const prefix = String.fromCharCode(buffer[0] ?? 0);
      const lineEnd = buffer.indexOf("\r\n");
      if (lineEnd < 0) return;
      const line = buffer.subarray(1, lineEnd).toString("utf8");
      if (prefix === "+") {
        socket.end();
        resolve(line);
        return;
      }
      if (prefix === ":") {
        socket.end();
        resolve(Number(line));
        return;
      }
      if (prefix === "-") {
        socket.destroy();
        reject(new Error(line));
        return;
      }
      if (prefix === "$") {
        const length = Number(line);
        if (length === -1) {
          socket.end();
          resolve(null);
          return;
        }
        const start = lineEnd + 2;
        if (buffer.length < start + length + 2) return;
        socket.end();
        resolve(buffer.subarray(start, start + length).toString("utf8"));
      }
    });
  });
}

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
  return { cookie, userId: credential.userId, username };
}

function headers(cookie: string) {
  return {
    cookie,
    origin: config.WEB_ORIGIN,
    "content-type": "application/json",
  };
}

function nextUtcMidnight(value: string): string {
  const date = new Date(value);
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  ).toISOString();
}

function directUrl(base: string, username: string): string {
  return `${base}/api/v1/whistles/users/${encodeURIComponent(username)}`;
}

function postDirect(base: string, cookie: string, username: string, body: string) {
  return fetch(directUrl(base, username), {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({ body }),
  });
}

test("direct User Whistle derives one protected canonical User pair through the shared engine", async () => {
  await redisCommand(["FLUSHDB"]);
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const createdUserIds: string[] = [];

  try {
    const anonymousList = await fetch(directUrl(base, "no_user"), {
      headers: { origin: config.WEB_ORIGIN },
    });
    assert.equal(anonymousList.status, 401);

    const anonymousSend = await fetch(directUrl(base, "no_user"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.WEB_ORIGIN,
      },
      body: JSON.stringify({ body: "anonymous" }),
    });
    assert.equal(anonymousSend.status, 401);

    const sender = await register(base, `user_whistle_sender_${suffix}`);
    const target = await register(base, `user_whistle_target_${suffix}`);
    const outsider = await register(base, `user_whistle_outsider_${suffix}`);
    createdUserIds.push(sender.userId, target.userId, outsider.userId);

    const body = "meet at the pitch?";
    const sent = await postDirect(base, sender.cookie, target.username.toUpperCase(), body);
    assert.equal(sent.status, 201);
    const sentPayload = (await sent.json()) as {
      whistle: {
        id: string;
        body: string;
        createdAt: string;
        expiresAt: string;
      };
      remainingToday: number;
      resetsAt: string;
    };
    assert.equal(sentPayload.whistle.body, body);
    assert.equal(sentPayload.remainingToday, 10);
    assert.equal(sentPayload.whistle.expiresAt, nextUtcMidnight(sentPayload.whistle.createdAt));
    assert.equal(sentPayload.resetsAt, sentPayload.whistle.expiresAt);

    const metadata = await db.whistleMetadata.findUniqueOrThrow({
      where: { id: sentPayload.whistle.id },
    });
    assert.equal(metadata.contextType, "USER_DIRECT");
    assert.equal(metadata.contextId, [sender.userId, target.userId].sort().join(":"));
    assert.equal(Object.hasOwn(metadata, "body"), false);

    const redisBody = await redisCommand(["GET", `whistle:body:${sentPayload.whistle.id}`]);
    assert.equal(redisBody, body);

    const intent = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
        payload: { path: ["whistleId"], equals: metadata.id },
      },
    });
    assert.equal(JSON.stringify(intent.payload).includes(body), false);
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 0);
    const handler = createWhistleNotificationHandler(db);
    const failedDelivery = new OutboxRunner(
      new OutboxRepository(db),
      new Map([
        [
          WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
          async (event) => {
            if (event.id === intent.id) throw new Error("notification storage unavailable");
            await handler(event);
          },
        ],
      ]),
    );
    await failedDelivery.runOnce();
    const pending = await db.outboxEvent.findUniqueOrThrow({ where: { id: intent.id } });
    assert.equal(pending.status, "PENDING");
    assert.equal(pending.attempts, 1);
    assert.equal(await redisCommand(["GET", `whistle:body:${metadata.id}`]), body);
    assert.equal(await db.whistleMetadata.count({ where: { id: metadata.id } }), 1);
    await db.outboxEvent.update({ where: { id: intent.id }, data: { availableAt: new Date() } });
    await new OutboxRunner(
      new OutboxRepository(db),
      new Map([[WHISTLE_NOTIFICATION_REQUESTED_TOPIC, handler]]),
    ).runOnce();
    assert.equal(
      (await db.outboxEvent.findUniqueOrThrow({ where: { id: intent.id } })).status,
      "DELIVERED",
    );
    const notice = await db.userNotification.findFirstOrThrow({
      where: { whistleId: metadata.id },
    });
    assert.equal(notice.recipientUserId, target.userId);
    assert.equal(notice.actorUserId, sender.userId);
    const readAt = new Date();
    await db.userNotification.update({ where: { id: notice.id }, data: { readAt } });
    await handler({ id: intent.id, topic: intent.topic, payload: intent.payload });
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 1);
    assert.deepEqual(
      (await db.userNotification.findUniqueOrThrow({ where: { id: notice.id } })).readAt,
      readAt,
    );

    // Model a Worker stopping after a delivery commit but before acknowledging its lease.
    await db.outboxEvent.update({
      where: { id: intent.id },
      data: { status: "PROCESSING", claimedAt: new Date(Date.now() - 120_001) },
    });
    await new OutboxRunner(
      new OutboxRepository(db),
      new Map([[WHISTLE_NOTIFICATION_REQUESTED_TOPIC, handler]]),
    ).runOnce();
    assert.equal(
      (await db.outboxEvent.findUniqueOrThrow({ where: { id: intent.id } })).status,
      "DELIVERED",
    );
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 1);
    assert.deepEqual(
      (await db.userNotification.findUniqueOrThrow({ where: { id: notice.id } })).readAt,
      readAt,
    );

    const actionUrl = `${base}/api/v1/notifications/${notice.id}/whistle-action`;
    const action = await fetch(actionUrl, { headers: headers(target.cookie) });
    assert.equal(action.status, 200);
    assert.equal(action.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await action.json(), {
      kind: "OPEN_WHISTLE",
      expiresAt: metadata.expiresAt.toISOString(),
      conversation: { kind: "USER_DIRECT", username: sender.username },
    });
    const foreignAction = await fetch(actionUrl, { headers: headers(outsider.cookie) });
    const unknownAction = await fetch(`${base}/api/v1/notifications/unknown/whistle-action`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(foreignAction.status, 404);
    assert.equal(unknownAction.status, 404);
    assert.deepEqual(await foreignAction.json(), await unknownAction.json());

    const board = await fetch(`${base}/api/v1/whistles/board?category=direct`, {
      headers: headers(target.cookie),
    });
    assert.equal(board.status, 200);
    const boardPayload = await board.json();
    assert.equal(boardPayload.items[0]?.activityId, metadata.id);
    assert.equal(boardPayload.items[0]?.category, "direct");
    assert.ok(!JSON.stringify(boardPayload).includes(metadata.contextId));
    assert.ok(!JSON.stringify(boardPayload).includes(body));
    const boardConversationUrl = `${base}/api/v1/whistles/contexts/BOARD_ACTIVITY/${metadata.id}`;
    assert.equal(
      (await fetch(boardConversationUrl, { headers: headers(target.cookie) })).status,
      200,
    );
    assert.equal(
      (await fetch(boardConversationUrl, { headers: headers(outsider.cookie) })).status,
      404,
    );
    const foreignReply = await fetch(directUrl(base, sender.username), {
      method: "POST",
      headers: { ...headers(outsider.cookie), "content-type": "application/json" },
      body: JSON.stringify({ body: "unauthorized", notificationId: notice.id }),
    });
    assert.equal(foreignReply.status, 404);
    const reply = await fetch(directUrl(base, sender.username), {
      method: "POST",
      headers: { ...headers(target.cookie), "content-type": "application/json" },
      body: JSON.stringify({ body: "reply through the notice", notificationId: notice.id }),
    });
    assert.equal(reply.status, 201);
    const replyPayload = await reply.json();
    assert.equal(replyPayload.remainingToday, 10);
    assert.equal(replyPayload.whistle.body, "reply through the notice");
    assert.equal(
      (
        await db.whistleMetadata.findUniqueOrThrow({
          where: { id: replyPayload.whistle.id },
        })
      ).contextId,
      metadata.contextId,
    );

    const boardUrl = new URL("/api/v1/whistles/board", base);
    const loadBoard = async (cookie: string) => {
      const response = await fetch(boardUrl, { headers: headers(cookie) });
      assert.equal(response.status, 200);
      return (await response.json()) as WhistleBoardPage;
    };
    const seededContextCount = Number(process.env.HOOMA_BOARD_VOLUME ?? 160);
    await db.$executeRaw(Prisma.sql`
      INSERT INTO "WhistleMetadata" ("id", "contextType", "contextId", "authorUserId", "createdAt", "expiresAt")
      SELECT ${outsider.userId} || ':' || t || ':' || n, t::"WhistleContextType",
        CASE WHEN t = 'USER_DIRECT' THEN ${outsider.userId} || ':absent-' || n ELSE 'foreign-' || n END,
        ${outsider.userId}, ${new Date()}, ${metadata.expiresAt}
      FROM generate_series(1, ${seededContextCount}::integer) AS n
      CROSS JOIN (VALUES ('USER_DIRECT'), ('COMMUNITY'), ('GAMER_DIRECT')) AS types(t)
    `);
    // Each fixture has current-day metadata, but none of the ten newest keys has a Redis body.
    await db.whistleMetadata.createMany({
      data: Array.from({ length: 10 }, (_, index) => ({
        id: `missing-${index}-${metadata.id}`,
        authorUserId: outsider.userId,
        contextType: metadata.contextType,
        contextId: metadata.contextId,
        createdAt: new Date(),
        expiresAt: metadata.expiresAt,
      })),
    });
    boardUrl.searchParams.set("category", "direct");
    boardUrl.searchParams.set("search", sender.username.toUpperCase());
    const firstBoardPage = await loadBoard(target.cookie);
    assert.deepEqual(firstBoardPage.items, []);
    assert.ok(firstBoardPage.nextCursor);
    boardUrl.searchParams.set("cursor", firstBoardPage.nextCursor);
    const foreignCursor = await fetch(boardUrl, { headers: headers(outsider.cookie) });
    assert.equal(foreignCursor.status, 400);
    const resumedBoardPage = await loadBoard(target.cookie);
    assert.deepEqual(
      resumedBoardPage.items.map(({ activityId }) => activityId),
      [replyPayload.whistle.id],
    );
    assert.equal(resumedBoardPage.nextCursor, null);
    assert.equal(
      (
        await fetch(`${base}/api/v1/whistles/contexts/BOARD_ACTIVITY/${replyPayload.whistle.id}`, {
          headers: headers(target.cookie),
        })
      ).status,
      200,
    );
    boardUrl.search = "";
    const community = await db.community.create({
      data: {
        slug: `whistle-board-${suffix}`,
        name: "Scoped Board",
        createdByUserId: sender.userId,
      },
    });
    const extraCommunities = Array.from({ length: 20 }, (_, index) => ({
      id: `board-${metadata.id}-${index}`,
      slug: `whistle-board-${suffix}-${index}`,
      name: "Scoped Board",
      createdByUserId: sender.userId,
    }));
    const communityIds = [community.id, ...extraCommunities.map(({ id }) => id)];
    const scopedId = `community-${metadata.id}`;
    try {
      await db.communityMembership.create({
        data: { communityId: community.id, userId: target.userId },
      });
      await db.whistleMetadata.create({
        data: {
          id: scopedId,
          authorUserId: outsider.userId,
          contextType: "COMMUNITY",
          contextId: community.id,
          expiresAt: metadata.expiresAt,
        },
      });
      await redisCommand([
        "SET",
        `whistle:body:${scopedId}`,
        "membership scoped",
        "PXAT",
        String(metadata.expiresAt.getTime()),
      ]);
      boardUrl.searchParams.set("category", "community");
      boardUrl.searchParams.set("search", "Scoped Board");
      assert.deepEqual(
        (await loadBoard(target.cookie)).items.map((row) => row.activityId),
        [scopedId],
      );
      assert.deepEqual((await loadBoard(outsider.cookie)).items, []);
      await db.community.createMany({ data: extraCommunities });
      await db.communityMembership.createMany({
        data: extraCommunities.map(({ id }) => ({ communityId: id, userId: target.userId })),
      });
      const sameTime = new Date();
      await db.whistleMetadata.createMany({
        data: extraCommunities.map(({ id }) => ({
          id,
          contextId: id,
          contextType: "COMMUNITY",
          authorUserId: outsider.userId,
          createdAt: sameTime,
          expiresAt: metadata.expiresAt,
        })),
      });
      await Promise.all(
        extraCommunities.map(({ id }) =>
          redisCommand([
            "SET",
            `whistle:body:${id}`,
            "active conversation",
            "PXAT",
            String(metadata.expiresAt.getTime()),
          ]),
        ),
      );
      const communityFirst = await loadBoard(target.cookie);
      assert.equal(communityFirst.items.length, 20);
      assert.ok(communityFirst.nextCursor);
      boardUrl.searchParams.set("cursor", communityFirst.nextCursor);
      const communityNext = await loadBoard(target.cookie);
      assert.deepEqual(
        communityNext.items.map(({ activityId }) => activityId),
        [scopedId],
      );
      assert.equal(communityNext.nextCursor, null);
      assert.equal(
        new Set(
          [...communityFirst.items, ...communityNext.items].map(({ activityId }) => activityId),
        ).size,
        21,
      );
      boardUrl.searchParams.delete("cursor");
      await db.communityMembership.updateMany({
        where: { communityId: { in: communityIds }, userId: target.userId },
        data: { leftAt: new Date() },
      });
      assert.deepEqual((await loadBoard(target.cookie)).items, []);
      const revokedUrl = `${base}/api/v1/whistles/contexts/BOARD_ACTIVITY/${scopedId}`;
      assert.equal((await fetch(revokedUrl, { headers: headers(target.cookie) })).status, 404);
      assert.equal(
        (
          await fetch(revokedUrl, {
            method: "POST",
            headers: headers(target.cookie),
            body: JSON.stringify({ body: "revoked" }),
          })
        ).status,
        404,
      );
    } finally {
      await db.community.deleteMany({ where: { id: { in: communityIds } } });
    }

    const reciprocal = await fetch(directUrl(base, sender.username), {
      headers: headers(target.cookie),
    });
    assert.equal(reciprocal.status, 200);
    const reciprocalPayload = (await reciprocal.json()) as {
      items: Array<{ id: string; body: string }>;
    };
    assert.equal(
      reciprocalPayload.items.find((item) => item.id === sentPayload.whistle.id)?.body,
      body,
    );
    assert.equal(
      reciprocalPayload.items.find((item) => item.id === replyPayload.whistle.id)?.body,
      "reply through the notice",
    );

    const outsiderList = await fetch(directUrl(base, sender.username), {
      headers: headers(outsider.cookie),
    });
    assert.equal(outsiderList.status, 200);
    const outsiderPayload = (await outsiderList.json()) as {
      items: Array<{ id: string }>;
    };
    assert.equal(
      outsiderPayload.items.some((item) => item.id === sentPayload.whistle.id),
      false,
    );

    const selfWhistle = await postDirect(base, sender.cookie, sender.username, "self");
    assert.equal(selfWhistle.status, 400);

    const unknownWhistle = await postDirect(base, sender.cookie, `not_a_real_${suffix}`, "unknown");
    assert.equal(unknownWhistle.status, 404);

    const rawContextAttempt = await fetch(
      `${base}/api/v1/whistles/contexts/USER_DIRECT/${encodeURIComponent(metadata.contextId)}`,
      { headers: headers(sender.cookie) },
    );
    assert.equal(rawContextAttempt.status, 400);

    const tooLong = await postDirect(base, sender.cookie, target.username, "⚽".repeat(34));
    assert.equal(tooLong.status, 400);

    for (let index = 0; index < 10; index += 1) {
      const response = await postDirect(base, sender.cookie, target.username, `direct-${index}`);
      assert.equal(response.status, 201);
    }
    const twelfth = await postDirect(base, sender.cookie, target.username, "quota-denied");
    assert.equal(twelfth.status, 429);
    assert.equal(
      await db.outboxEvent.count({
        where: {
          topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
          payload: { path: ["actorUserId"], equals: sender.userId },
        },
      }),
      11,
    );
    await redisCommand(["DEL", `whistle:body:${metadata.id}`]);
    const missingAction = await fetch(actionUrl, { headers: headers(target.cookie) });
    assert.equal(missingAction.status, 404);
    const missingBody = await fetch(directUrl(base, target.username), {
      headers: headers(sender.cookie),
    });
    assert.equal(
      (await missingBody.json()).items.some((item: { id: string }) => item.id === metadata.id),
      false,
    );
    await handler({ id: intent.id, topic: intent.topic, payload: intent.payload });
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 1);
    const delivery = new PrismaNotificationDeliveryRepository(db, new PrismaAuditWriter(db));
    await db.outboxEvent.update({
      where: { id: intent.id },
      data: {
        status: "FAILED",
        attempts: 8,
        lastError: "private delivery details",
      },
    });
    const failure = (await delivery.failures()).find((item) => item.id === intent.id);
    assert.equal(failure?.attempts, 8);
    assert.ok(!JSON.stringify(failure).includes("private delivery details"));
    assert.equal(await delivery.replay(intent.id, target.userId), true);
    assert.equal(await delivery.replay(intent.id, target.userId), false);
    await db.outboxEvent.update({ where: { id: intent.id }, data: { status: "FAILED" } });
    await db.whistleMetadata.update({
      where: { id: metadata.id },
      data: { expiresAt: new Date(0) },
    });
    assert.equal(await delivery.replay(intent.id, target.userId), false);
    await db.whistleMetadata.update({ where: { id: scopedId }, data: { expiresAt: new Date(1) } });
    await db.userNotification.delete({ where: { id: notice.id } });
    await handler({ id: intent.id, topic: intent.topic, payload: intent.payload });
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 0);
    assert.equal((await cleanupExpiredWhistles(db, new Date(), 1)).deletedMetadata, 1);
    assert.equal(await db.whistleMetadata.count({ where: { id: scopedId } }), 1);
    assert.equal((await cleanupExpiredWhistles(db, new Date(), 1)).deletedMetadata, 1);
    assert.equal(await db.whistleMetadata.count({ where: { id: scopedId } }), 0);
    assert.equal(await db.whistleMetadata.count({ where: { id: metadata.id } }), 0);
    assert.equal(await db.whistleMetadata.count({ where: { id: replyPayload.whistle.id } }), 1);
    assert.equal(
      await db.auditLog.count({
        where: { action: "NOTIFICATION_DELIVERY_REPLAY_REQUESTED", entityId: intent.id },
      }),
      1,
    );
    assert.equal(await db.outboxEvent.count({ where: { id: intent.id } }), 0);
    await handler({ id: intent.id, topic: intent.topic, payload: intent.payload });
    assert.equal(await db.userNotification.count({ where: { whistleId: metadata.id } }), 0);
  } finally {
    if (createdUserIds.length) {
      for (const userId of createdUserIds)
        await db.outboxEvent.deleteMany({
          where: {
            topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
            payload: { path: ["actorUserId"], equals: userId },
          },
        });
      await db.whistleMetadata.deleteMany({
        where: { authorUserId: { in: createdUserIds } },
      });
      await db.auditLog.deleteMany({
        where: {
          actorUserId: { in: createdUserIds },
          action: "NOTIFICATION_DELIVERY_REPLAY_REQUESTED",
        },
      });
      await db.webSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await db.webCredential.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await db.userPresentation.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await db.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await redisCommand(["FLUSHDB"]);
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("Whistle metadata, quota and notification intent commit atomically and private contexts stay silent", async () => {
  const [actor, recipient] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const now = new Date();
  const input = {
    id: crypto.randomUUID(),
    authorUserId: actor.id,
    contextType: "USER_DIRECT" as const,
    contextId: [actor.id, recipient.id].sort().join(":"),
    createdAt: now,
    expiresAt: new Date(nextUtcMidnight(now.toISOString())),
    dayKey: now.toISOString().slice(0, 10),
    dailyLimit: 11,
    notificationRecipientUserId: recipient.id,
  };
  const failing = db.$extends({
    query: {
      outboxEvent: {
        async create() {
          throw new Error("intent write failed");
        },
      },
    },
  });
  const repository = new PrismaWhistleRepository(db);
  try {
    await assert.rejects(
      new PrismaWhistleRepository(failing as unknown as PrismaClient).createWithDailyQuota(input),
      /intent write failed/,
    );
    assert.equal(await db.whistleMetadata.count({ where: { authorUserId: actor.id } }), 0);
    assert.equal(await repository.quotaUsed(actor.id, input.dayKey), 0);
    const committed = await repository.createWithDailyQuota(input);
    assert.equal(committed?.quotaUsed, 1);
    const concurrent = await Promise.all(
      Array.from({ length: 12 }, () =>
        repository.createWithDailyQuota({ ...input, id: crypto.randomUUID() }),
      ),
    );
    assert.equal(concurrent.filter(Boolean).length, 10);
    assert.equal(await repository.quotaUsed(actor.id, input.dayKey), 11);
    assert.equal(
      await db.outboxEvent.count({
        where: {
          topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
          payload: { path: ["actorUserId"], equals: actor.id },
        },
      }),
      11,
    );
    // Infrastructure rejects an intent for a context that has no notification audience.
    await assert.rejects(
      repository.createWithDailyQuota({
        ...input,
        id: crypto.randomUUID(),
        authorUserId: recipient.id,
        contextType: "RIDE_PARTICIPATION",
        notificationRecipientUserId: actor.id,
      }),
    );
    assert.equal(await repository.quotaUsed(recipient.id, input.dayKey), 0);
    for (const contextType of ["RIDE_PARTICIPATION", "RIDE_REQUEST_RESPONSE"] as const) {
      assert.ok(
        await repository.createWithDailyQuota({
          ...input,
          id: crypto.randomUUID(),
          authorUserId: recipient.id,
          contextType,
          notificationRecipientUserId: undefined,
        }),
      );
    }
    assert.equal(
      await db.outboxEvent.count({
        where: {
          topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
          payload: { path: ["actorUserId"], equals: recipient.id },
        },
      }),
      0,
    );
    const ride = await repository.createWithDailyQuota({
      ...input,
      id: crypto.randomUUID(),
      authorUserId: recipient.id,
      contextType: "RIDE",
      notificationRecipientUserId: actor.id,
    });
    const intent = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
        payload: { path: ["whistleId"], equals: ride!.id },
      },
    });
    await createWhistleNotificationHandler(db)({
      id: intent.id,
      topic: intent.topic,
      payload: intent.payload,
    });
    assert.equal(
      await db.userNotification.count({
        where: { whistleId: ride!.id, type: "RIDE_WHISTLE", recipientUserId: actor.id },
      }),
      1,
    );
    await assert.rejects(
      createWhistleNotificationHandler(db)({
        id: "invalid",
        topic: intent.topic,
        payload: { ...(intent.payload as Record<string, string>), body: "must not be retained" },
      }),
      /Invalid Whistle notification intent/,
    );
  } finally {
    for (const userId of [actor.id, recipient.id])
      await db.outboxEvent.deleteMany({
        where: {
          topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
          payload: { path: ["actorUserId"], equals: userId },
        },
      });
    await db.whistleMetadata.deleteMany({
      where: { authorUserId: { in: [actor.id, recipient.id] } },
    });
    await db.user.deleteMany({ where: { id: { in: [actor.id, recipient.id] } } });
  }
});

test("moderation sanction and clear intents are transactional and idempotently delivered", async () => {
  const [actor, recipient] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const repository = new PrismaIdentityAdminRepository(db, new PrismaAuditWriter(db));
  const sanctionId = crypto.randomUUID();
  const createdAt = new Date();
  const handler = createModerationNotificationHandler(db);

  try {
    await repository.issueUserSanction({
      sanctionId,
      actorUserId: actor.id,
      targetUserId: recipient.id,
      actionType: "READ_ONLY",
      notificationType: "MODERATION_READ_ONLY",
      reason: "private moderation reason",
      expiresAt: null,
      createdAt,
    });
    const issuedIntent = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: MODERATION_NOTIFICATION_REQUESTED_TOPIC,
        aggregateId: sanctionId,
      },
    });
    assert.equal(JSON.stringify(issuedIntent.payload).includes("private moderation reason"), false);
    await handler({
      id: issuedIntent.id,
      topic: issuedIntent.topic,
      payload: issuedIntent.payload,
    });
    await handler({
      id: issuedIntent.id,
      topic: issuedIntent.topic,
      payload: issuedIntent.payload,
    });
    assert.equal(
      await db.userNotification.count({ where: { sanctionId, type: "MODERATION_READ_ONLY" } }),
      1,
    );

    const clearedAt = await repository.clearUserSanction({
      actorUserId: actor.id,
      targetUserId: recipient.id,
      sanctionId,
      reason: "appeal accepted",
      notificationType: "MODERATION_SANCTION_CLEARED",
    });
    assert.ok(clearedAt);
    const clearIntent = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: MODERATION_NOTIFICATION_REQUESTED_TOPIC,
        aggregateId: sanctionId,
        payload: { path: ["type"], equals: "MODERATION_SANCTION_CLEARED" },
      },
    });
    await handler({ id: clearIntent.id, topic: clearIntent.topic, payload: clearIntent.payload });
    assert.equal(
      await db.userNotification.count({
        where: { sanctionId, type: "MODERATION_SANCTION_CLEARED", recipientUserId: recipient.id },
      }),
      1,
    );
    assert.equal(
      await db.auditLog.count({
        where: { entityId: recipient.id, action: "USER_SANCTION_READ_ONLY" },
      }),
      1,
    );
  } finally {
    await db.outboxEvent.deleteMany({
      where: { topic: MODERATION_NOTIFICATION_REQUESTED_TOPIC, aggregateId: sanctionId },
    });
    // UserSanction.actorUser is ON DELETE RESTRICT. Deleting both users in one statement only
    // succeeds when the recipient's row happens to be removed first (its cascade then clears the
    // sanction before the restrict check), which depends on physical row order. Remove this
    // fixture's own sanction explicitly so cleanup never depends on that order.
    await db.userSanction.deleteMany({ where: { id: sanctionId } });
    await db.user.deleteMany({ where: { id: { in: [actor.id, recipient.id] } } });
  }
});
