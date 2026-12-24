import { WHISTLE_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/whistle";
import { createWhistleNotificationHandler } from "../apps/worker/src/notifications/whistle-notification.js";
import { OutboxRunner } from "../apps/worker/src/outbox/outbox.runner.js";
import { OutboxRepository } from "../apps/worker/src/outbox/outbox.repository.js";
import assert from "node:assert/strict";
import test from "node:test";
import { sign } from "@tma.js/init-data-node";
import { loadApiConfig, type ApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for recovery integration tests");

const telegramBotToken = "integration-test-token";
const telegramUserId = 99112233;
const telegramInitData = sign(
  {
    user: {
      id: telegramUserId,
      first_name: "Crypto",
      last_name: "Templar",
      username: "CryptoTemplar",
      language_code: "en",
    },
  },
  telegramBotToken,
  new Date(),
);

const loadedConfig = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: telegramBotToken,
});
const config: ApiConfig = { ...loadedConfig, TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: 0 };
const db = getDatabaseClient();

async function cleanupTestAccounts() {
  const rows = await db.webCredential.findMany({
    where: { loginUsername: { in: ["recovery_cryptotemplar", "recovery_unlinked"] } },
    select: { userId: true },
  });
  const telegram = await db.telegramIdentity.findUnique({
    where: { telegramUserId: BigInt(telegramUserId) },
    select: { userId: true },
  });
  const userIds = [
    ...new Set([...rows.map((row) => row.userId), ...(telegram ? [telegram.userId] : [])]),
  ];
  for (const actorUserId of userIds)
    await db.outboxEvent.deleteMany({
      where: {
        topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
        payload: { path: ["actorUserId"], equals: actorUserId },
      },
    });
  if (userIds.length > 0) await db.user.deleteMany({ where: { id: { in: userIds } } });
}

async function registerWeb(base: string, loginUsername: string, password: string): Promise<string> {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername,
      password,
      displayUsername: loginUsername,
      displayName: loginUsername,
      email: null,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie?.includes(`${config.SESSION_COOKIE_NAME}=`));
  return cookie;
}

test("linked Telegram recovery uses HOOMA notifications and resets the Web password", async () => {
  await cleanupTestAccounts();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const oldPassword = "correct horse battery staple";
    const newPassword = "new correct horse battery staple";
    const webCookie = await registerWeb(base, "recovery_cryptotemplar", oldPassword);
    const credential = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: "recovery_cryptotemplar" },
      select: { userId: true },
    });
    await db.telegramIdentity.create({
      data: {
        userId: credential.userId,
        telegramUserId: BigInt(telegramUserId),
        telegramUsername: "CryptoTemplar",
      },
    });

    const request = await fetch(`${base}/api/public/v1/auth/password-recovery/request`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ loginUsername: "Recovery_CryptoTemplar" }),
    });
    assert.equal(request.status, 202);

    const notification = await db.userNotification.findFirstOrThrow({
      where: { recipientUserId: credential.userId, type: "PASSWORD_RECOVERY" },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(notification.actorUserId, null);
    assert.equal(notification.readAt, null);
    assert.equal(
      await db.passwordRecoveryChallenge.count({
        where: { userId: credential.userId, consumedAt: null },
      }),
      0,
    );

    const webReveal = await fetch(
      `${base}/api/v1/auth/password-recovery/notifications/${notification.id}/code`,
      { method: "POST", headers: { cookie: webCookie, origin: config.WEB_ORIGIN } },
    );
    assert.equal(webReveal.status, 403);

    const pageResponse = await fetch(`${base}/api/v1/notifications`, {
      headers: { authorization: `tma ${telegramInitData}` },
    });
    assert.equal(pageResponse.status, 200);
    const page = (await pageResponse.json()) as {
      unreadCount: number;
      items: Array<{ type: string; actorUserId: string | null }>;
    };
    assert.equal(page.unreadCount, 1);
    assert.equal(page.items[0]?.type, "PASSWORD_RECOVERY");
    assert.equal(page.items[0]?.actorUserId, null);

    const reveal = await fetch(
      `${base}/api/v1/auth/password-recovery/notifications/${notification.id}/code`,
      {
        method: "POST",
        headers: {
          authorization: `tma ${telegramInitData}`,
          origin: config.TELEGRAM_ORIGIN,
        },
      },
    );
    assert.equal(reveal.status, 200);
    const recovery = (await reveal.json()) as {
      loginUsername: string;
      code: string;
      expiresAt: string;
    };
    assert.equal(recovery.loginUsername, "recovery_cryptotemplar");
    assert.match(recovery.code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    const challenge = await db.passwordRecoveryChallenge.findFirstOrThrow({
      where: { userId: credential.userId, consumedAt: null },
      orderBy: { createdAt: "desc" },
      select: { codeHash: true },
    });
    assert.notEqual(challenge.codeHash, recovery.code);
    assert.match(challenge.codeHash, /^\$argon2id\$/);

    const reset = await fetch(`${base}/api/public/v1/auth/password-recovery/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({
        loginUsername: "recovery_cryptotemplar",
        code: recovery.code,
        newPassword,
      }),
    });
    assert.equal(reset.status, 200);

    const oldLogin = await fetch(`${base}/api/public/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ loginUsername: "recovery_cryptotemplar", password: oldPassword }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${base}/api/public/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ loginUsername: "recovery_cryptotemplar", password: newPassword }),
    });
    assert.equal(newLogin.status, 200);

    await registerWeb(base, "recovery_unlinked", "another correct horse battery staple");
    const unlinked = await fetch(`${base}/api/public/v1/auth/password-recovery/request`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ loginUsername: "recovery_unlinked" }),
    });
    assert.equal(unlinked.status, 202);

    const unknown = await fetch(`${base}/api/public/v1/auth/password-recovery/request`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ loginUsername: "does.not.exist" }),
    });
    assert.equal(unknown.status, 202);
    assert.equal(await db.userNotification.count({ where: { type: "PASSWORD_RECOVERY" } }), 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await cleanupTestAccounts();
  }
});

test("inbox HTTP is private and read state is scoped to the same visible canonical recipient", async () => {
  await cleanupTestAccounts();
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const recipientCookie = await registerWeb(
      base,
      "recovery_cryptotemplar",
      "recipient test password",
    );
    const otherCookie = await registerWeb(base, "recovery_unlinked", "other account test password");
    const recipient = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: "recovery_cryptotemplar" },
    });
    const other = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: "recovery_unlinked" },
    });
    await db.telegramIdentity.create({
      data: { userId: recipient.userId, telegramUserId: BigInt(telegramUserId) },
    });
    await container.userNotificationService.notifyModerationSanction({
      recipientUserId: recipient.userId,
      actorUserId: other.userId,
      sanctionId: "n01-sanction",
      actionType: "YELLOW_CARD_WARNING",
      strikeNumber: 1,
      expiresAt: new Date(0),
      createdAt: new Date(),
    });
    const visible = await db.userNotification.findFirstOrThrow({
      where: { recipientUserId: recipient.userId },
    });
    const hidden = await db.userNotification.create({
      data: {
        recipientUserId: recipient.userId,
        type: "DIRECT_USER_WHISTLE",
        contextType: "TEAM",
        contextId: "n01-hidden",
      },
    });
    const expired = await db.userNotification.create({
      data: {
        recipientUserId: recipient.userId,
        type: "PASSWORD_RECOVERY",
        contextType: "USER_DIRECT",
        contextId: recipient.userId,
        expiresAt: new Date(0),
      },
    });
    const webHeaders = { cookie: recipientCookie, origin: config.WEB_ORIGIN };
    const telegramHeaders = {
      authorization: `tma ${telegramInitData}`,
      origin: config.TELEGRAM_ORIGIN,
    };
    const readPage = async (headers: Record<string, string>) => {
      const response = await fetch(`${base}/api/v1/notifications?recipientUserId=${other.userId}`, {
        headers,
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return (await response.json()) as {
        unreadCount: number;
        items: Array<{ id: string; readAt: string | null }>;
      };
    };
    const webPage = await readPage(webHeaders);
    assert.deepEqual(await readPage(telegramHeaders), webPage);
    assert.equal(webPage.unreadCount, 1);
    assert.deepEqual(
      webPage.items.map((item) => item.id),
      [visible.id],
    );
    assert.deepEqual(await readPage({ cookie: otherCookie }), { unreadCount: 0, items: [] });
    const mark = async (id: string, headers: Record<string, string>, status: number) => {
      const response = await fetch(`${base}/api/v1/notifications/${id}/read`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ recipientUserId: recipient.userId }),
      });
      assert.equal(response.status, status);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return response.json();
    };
    const inaccessible = await mark(
      visible.id,
      { cookie: otherCookie, origin: config.WEB_ORIGIN },
      404,
    );
    assert.deepEqual(await mark("n01-unknown", webHeaders, 404), inaccessible);
    for (const headers of [webHeaders, telegramHeaders]) {
      assert.deepEqual(await mark(hidden.id, headers, 404), inaccessible);
      assert.deepEqual(await mark(expired.id, headers, 404), inaccessible);
    }
    assert.deepEqual(await mark(visible.id, webHeaders, 200), { ok: true });
    const saved = await db.userNotification.findUniqueOrThrow({ where: { id: visible.id } });
    assert.ok(saved.readAt);
    assert.deepEqual(await mark(visible.id, telegramHeaders, 200), { ok: true });
    assert.deepEqual(
      (await db.userNotification.findUniqueOrThrow({ where: { id: visible.id } })).readAt,
      saved.readAt,
    );
    const reopened = await readPage(telegramHeaders);
    assert.equal(reopened.unreadCount, 0);
    assert.equal(reopened.items[0]?.readAt, saved.readAt.toISOString());
    assert.equal(
      await db.userNotification.count({
        where: { id: { in: [hidden.id, expired.id] }, readAt: null },
      }),
      2,
    );
    // Exercise an existing domain producer through HTTP, not a fixture-only inbox insert.
    const sent = await fetch(`${base}/api/v1/whistles/users/recovery_cryptotemplar`, {
      method: "POST",
      headers: {
        cookie: otherCookie,
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ body: "N01 private isolated message" }),
    });
    assert.equal(sent.status, 201);
    await new OutboxRunner(
      new OutboxRepository(db),
      new Map([[WHISTLE_NOTIFICATION_REQUESTED_TOPIC, createWhistleNotificationHandler(db)]]),
    ).runOnce();
    const delivered = await readPage(telegramHeaders);
    assert.equal(delivered.unreadCount, 1);
    assert.equal(delivered.items.length, 2);
    assert.ok(!JSON.stringify(delivered).includes("N01 private isolated message"));
    assert.deepEqual(await readPage(webHeaders), delivered);
    assert.deepEqual(await readPage({ cookie: otherCookie }), { unreadCount: 0, items: [] });
    const whistleOnly = await fetch(`${base}/api/v1/notifications?category=whistle&unread=true`, {
      headers: webHeaders,
    });
    assert.equal(whistleOnly.status, 200);
    assert.deepEqual(
      (await whistleOnly.json()).items.map((item: { type: string }) => item.type),
      ["DIRECT_USER_WHISTLE"],
    );

    const liveRecovery = await db.userNotification.create({
      data: {
        recipientUserId: recipient.userId,
        type: "PASSWORD_RECOVERY",
        contextType: "USER_DIRECT",
        contextId: recipient.userId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await db.userNotification.createMany({
      data: Array.from({ length: 51 }, (_, index) => ({
        recipientUserId: recipient.userId,
        type: "MODERATION_READ_ONLY" as const,
        contextType: "USER_DIRECT" as const,
        contextId: recipient.userId,
        sanctionId: `notifications-page-${index}`,
      })),
    });
    const moderationPage = async (cursor?: string) => {
      const response = await fetch(
        `${base}/api/v1/notifications?category=moderation${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        { headers: webHeaders },
      );
      assert.equal(response.status, 200);
      return response.json();
    };
    const firstPage = await moderationPage();
    assert.equal(firstPage.items.length, 50);
    assert.equal(firstPage.unreadCount, 53);
    assert.ok(firstPage.nextCursor);
    const secondPage = await moderationPage(firstPage.nextCursor);
    assert.equal(secondPage.items.length, 2);
    assert.equal(secondPage.unreadCount, 53);
    assert.equal(
      new Set([...firstPage.items, ...secondPage.items].map((item) => item.id)).size,
      52,
    );
    const bulkRead = await fetch(`${base}/api/v1/notifications/read-all`, {
      method: "POST",
      headers: webHeaders,
    });
    assert.equal(bulkRead.status, 200);
    assert.deepEqual(await bulkRead.json(), { unreadCount: 1 });
    assert.equal(
      (await db.userNotification.findUniqueOrThrow({ where: { id: liveRecovery.id } })).readAt,
      null,
    );
    const bulkReadAgain = await fetch(`${base}/api/v1/notifications/read-all`, {
      method: "POST",
      headers: webHeaders,
    });
    assert.deepEqual(await bulkReadAgain.json(), { unreadCount: 1 });
    assert.deepEqual(
      (await db.userNotification.findUniqueOrThrow({ where: { id: visible.id } })).readAt,
      saved.readAt,
    );
    assert.equal(
      await db.userNotification.count({
        where: {
          recipientUserId: recipient.userId,
          sanctionId: { startsWith: "notifications-page-" },
          readAt: null,
        },
      }),
      0,
    );

    assert.equal((await fetch(`${base}/api/v1/notifications`)).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await cleanupTestAccounts();
  }
});
