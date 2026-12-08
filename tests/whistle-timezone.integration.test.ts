import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@hooma/database";
import { loadApiConfig } from "@hooma/config";
import { nextLocalMidnight } from "@hooma/domain/time";
import { PrismaWhistleRepository } from "../apps/api/src/modules/whistle/infrastructure/prisma-whistle.repository.js";
import { cleanupExpiredWhistles } from "../apps/worker/src/whistle/whistle-cleanup.js";
import { createWhistleNotificationHandler } from "../apps/worker/src/notifications/whistle-notification.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createApp } from "../apps/api/src/bootstrap/app.js";

if (!process.env.DATABASE_URL || !process.env.REDIS_URL)
  throw new Error("Disposable database/Redis required");
const db = getDatabaseClient();

test("account-serialized quota survives zone hopping, concurrency, midnight and message cleanup", async () => {
  const user = await db.user.create({ data: {} });
  const repository = new PrismaWhistleRepository(db);
  const now = new Date("2026-12-08T12:00:00Z");
  const expiresAt = nextLocalMidnight(now, "America/New_York");
  try {
    const sends = await Promise.all(
      Array.from({ length: 13 }, () =>
        repository.createWithDailyQuota({
          id: randomUUID(),
          authorUserId: user.id,
          contextType: "COMMUNITY",
          contextId: "timezone-fixture",
          createdAt: now,
          expiresAt,
          timeZone: "America/New_York",
          dailyLimit: 11,
        }),
      ),
    );
    assert.equal(sends.filter(Boolean).length, 11);
    const original = await db.whistleMetadata.findFirstOrThrow({
      where: { authorUserId: user.id },
    });
    for (const zone of ["Asia/Tokyo", "America/Los_Angeles", "America/New_York"]) {
      const quota = await repository.quota(user.id, now, zone);
      assert.equal(quota.used, 11);
      assert.ok(quota.resetsAt >= expiresAt);
      assert.equal(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          hour: "2-digit",
          hourCycle: "h23",
        }).format(quota.resetsAt),
        "00",
      );
      const refused = await repository.createWithDailyQuota({
        id: randomUUID(),
        authorUserId: user.id,
        contextType: "COMMUNITY",
        contextId: "timezone-fixture",
        createdAt: now,
        expiresAt: nextLocalMidnight(now, zone),
        timeZone: zone,
        dailyLimit: 11,
      });
      assert.equal(refused, null);
      assert.equal(
        (
          await db.whistleMetadata.findUniqueOrThrow({ where: { id: original.id } })
        ).expiresAt.toISOString(),
        expiresAt.toISOString(),
      );
    }
    const held = await repository.quota(user.id, now);
    assert.equal(held.resetsAt.toISOString(), "2026-12-11T05:00:00.000Z");
    // Cleanup of bodies/metadata must never replenish the retained account quota.
    await cleanupExpiredWhistles(db, expiresAt);
    assert.equal((await repository.quota(user.id, new Date(held.resetsAt.getTime() - 1))).used, 11);
    assert.equal((await repository.quota(user.id, held.resetsAt)).used, 0);
    assert.equal(
      (await repository.quota(user.id, held.resetsAt)).resetsAt.toISOString(),
      "2026-12-12T05:00:00.000Z",
    );
    assert.equal(
      (await repository.quota(user.id, held.resetsAt, "Asia/Tokyo")).resetsAt.toISOString(),
      "2026-12-12T15:00:00.000Z",
    );
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("device-derived zones reach server expiry; peers, notifications and board retain one immutable expiry", async () => {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: "test-token",
  });
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const users: string[] = [];
  const prefix = `tz${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  async function call(path: string, cookie: string, zone: string, body?: unknown) {
    return fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie,
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        "X-Hooma-Time-Zone": zone,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async function register(suffix: string) {
    const username = `${prefix}_${suffix}`;
    const response = await call("/api/public/v1/auth/register", "", "UTC", {
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: suffix,
    });
    assert.equal(response.status, 201, await response.clone().text());
    const user = await db.webCredential.findUniqueOrThrow({ where: { loginUsername: username } });
    users.push(user.userId);
    return { id: user.userId, username, cookie: response.headers.get("set-cookie")! };
  }
  try {
    const a = await register("sender");
    const b = await register("recipient");
    const response = await call(
      `/api/v1/whistles/users/${b.username}`,
      a.cookie,
      "America/New_York",
      {
        body: "Meet at the entrance?",
        createdAt: "2099-01-01",
        expiresAt: "2099-01-02",
        timeZone: "Pacific/Auckland",
      },
    );
    assert.equal(response.status, 201, await response.clone().text());
    const sent = (await response.json()) as {
      whistle: { id: string; createdAt: string; expiresAt: string };
    };
    const expected = nextLocalMidnight(
      new Date(sent.whistle.createdAt),
      "America/New_York",
    ).toISOString();
    assert.equal(sent.whistle.expiresAt, expected);
    assert.ok(Math.abs(Date.now() - Date.parse(sent.whistle.createdAt)) < 10_000);
    const intent = await db.outboxEvent.findFirstOrThrow({
      where: { payload: { path: ["whistleId"], equals: sent.whistle.id } },
    });
    await createWhistleNotificationHandler(db)({
      id: intent.id,
      topic: intent.topic,
      payload: intent.payload,
    });
    const notice = await db.userNotification.findFirstOrThrow({
      where: { whistleId: sent.whistle.id },
    });
    const view = await call(`/api/v1/notifications/${notice.id}/whistle`, b.cookie, "Asia/Tokyo");
    assert.equal(view.status, 200);
    const listed = (await view.json()) as {
      items: { id: string; expiresAt: string }[];
      resetsAt: string;
    };
    assert.equal(listed.items.find((item) => item.id === sent.whistle.id)?.expiresAt, expected);
    assert.notEqual(listed.resetsAt, expected);
    const changed = await call(
      `/api/v1/whistles/users/${b.username}`,
      a.cookie,
      "Pacific/Honolulu",
    );
    assert.equal(changed.status, 200);
    assert.equal(((await changed.json()) as typeof listed).items[0]?.expiresAt, expected);
    const board = await call("/api/v1/whistles/board", b.cookie, "Asia/Tokyo");
    assert.equal(board.status, 200);
    assert.equal(
      ((await board.json()) as { items: { activityId: string; expiresAt: string }[] }).items.find(
        (item) => item.activityId === sent.whistle.id,
      )?.expiresAt,
      expected,
    );
    const invalid = await call(`/api/v1/whistles/users/${b.username}`, a.cookie, "Mars/Olympus", {
      body: "Refuse invalid zone",
    });
    assert.equal(invalid.status, 400);
    const row = await db.whistleMetadata.findUniqueOrThrow({ where: { id: sent.whistle.id } });
    assert.equal(row.expiresAt.toISOString(), expected);
  } finally {
    await db.user.deleteMany({ where: { id: { in: users } } });
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
