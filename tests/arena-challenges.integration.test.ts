import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import type { Prisma } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createArenaChallengeNotificationHandler } from "../apps/worker/src/notifications/arena-challenge-notification.js";
import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();
const json = { "content-type": "application/json", origin: config.WEB_ORIGIN };

test("two participants complete, dispute, pause and read private Arena challenge history", async () => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`arena_a_${suffix}`, `arena_b_${suffix}`, `arena_c_${suffix}`];
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    async function register(username: string) {
      const response = await fetch(`${base}/api/public/v1/auth/register`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          loginUsername: username,
          password: "correct horse battery staple",
          displayUsername: username,
          displayName: `Gladiator ${username}`,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      assert.ok(cookie);
      return cookie;
    }
    const [alice, bob, stranger] = await Promise.all(usernames.map(register));
    async function call(cookie: string, path: string, method = "GET", body?: unknown) {
      return fetch(`${base}${path}`, {
        method,
        headers: { ...json, cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    }
    const enroll = (cookie: string) =>
      call(cookie, "/api/v1/arena/enrollment", "PUT", {
        privateConsent: true,
        nickname: "Arena name",
        sports: ["GYM_FITNESS"],
      });
    assert.equal((await enroll(alice)).status, 200);
    assert.equal((await enroll(bob)).status, 200);

    const created = await call(alice, "/api/v1/arena/challenges", "POST", {
      username: usernames[1],
    });
    assert.equal(created.status, 201, await created.clone().text());
    assert.equal(created.headers.get("cache-control"), "private, no-store");
    const challenge = (await created.json()) as {
      id: string;
      status: string;
      challenger: { username: string; nickname: string };
      challenged: { username: string };
    };
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.challenger.username, usernames[0]);
    assert.equal(challenge.challenger.nickname, "Arena name");
    assert.equal(challenge.challenged.username, usernames[1]);

    const outsider = await call(stranger, `/api/v1/arena/challenges/${challenge.id}`);
    assert.equal(outsider.status, 404);
    const event = await db.outboxEvent.findFirst({
      where: { topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC, aggregateId: challenge.id },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(event);
    await createArenaChallengeNotificationHandler(db)({
      id: event.id,
      topic: event.topic,
      payload: event.payload as Prisma.JsonValue,
    });
    assert.equal(
      await db.userNotification.count({
        where: {
          contextType: "ARENA",
          contextId: challenge.id,
          recipientUserId: (
            await db.userPresentation.findUniqueOrThrow({
              where: { username: usernames[1] },
              select: { userId: true },
            })
          ).userId,
        },
      }),
      1,
    );

    const accept = await call(bob, `/api/v1/arena/challenges/${challenge.id}/accept`, "POST");
    assert.equal(accept.status, 200, await accept.clone().text());
    assert.equal(((await accept.json()) as { status: string }).status, "ACCEPTED");
    const proposed = await call(alice, `/api/v1/arena/challenges/${challenge.id}/results`, "POST", {
      challengerRepetitions: 24,
      challengedRepetitions: 24,
    });
    assert.equal(proposed.status, 200, await proposed.clone().text());
    const pending = (await proposed.json()) as {
      resultProposals: Array<{ revision: number; status: string }>;
    };
    assert.equal(pending.resultProposals[0]?.revision, 1);
    assert.equal(pending.resultProposals[0]?.status, "PENDING_CONFIRMATION");
    const confirmed = await call(
      bob,
      `/api/v1/arena/challenges/${challenge.id}/results/1/respond`,
      "POST",
      { action: "CONFIRM" },
    );
    assert.equal(confirmed.status, 200, await confirmed.clone().text());
    assert.equal(((await confirmed.json()) as { status: string }).status, "COMPLETED");
    assert.equal((await call(alice, `/api/v1/arena/challenges/${challenge.id}`)).status, 200);

    const second = await call(alice, "/api/v1/arena/challenges", "POST", {
      username: usernames[1],
    });
    assert.equal(second.status, 201);
    const secondId = ((await second.json()) as { id: string }).id;
    assert.equal(
      (await call(bob, `/api/v1/arena/challenges/${secondId}/accept`, "POST")).status,
      200,
    );
    assert.equal((await call(alice, "/api/v1/arena/enrollment", "DELETE")).status, 200);
    assert.equal(
      (
        await call(bob, `/api/v1/arena/challenges/${secondId}/results`, "POST", {
          challengerRepetitions: 22,
          challengedRepetitions: 20,
        })
      ).status,
      409,
    );
    assert.equal((await enroll(alice)).status, 200);
    assert.equal(
      (
        await call(bob, `/api/v1/arena/challenges/${secondId}/results`, "POST", {
          challengerRepetitions: 22,
          challengedRepetitions: 20,
        })
      ).status,
      200,
    );
    const disputed = await call(
      alice,
      `/api/v1/arena/challenges/${secondId}/results/1/respond`,
      "POST",
      { action: "DISPUTE" },
    );
    assert.equal(disputed.status, 200);
    assert.equal(((await disputed.json()) as { status: string }).status, "DISPUTED");

    const third = await call(bob, "/api/v1/arena/challenges", "POST", { username: usernames[0] });
    assert.equal(third.status, 201);
    const thirdId = ((await third.json()) as { id: string }).id;
    assert.equal((await call(bob, "/api/v1/arena/enrollment", "DELETE")).status, 200);
    assert.equal((await call(alice, `/api/v1/arena/challenges/${thirdId}`)).status, 200);
    assert.equal(
      (
        await db.arenaChallenge.findUniqueOrThrow({
          where: { id: thirdId },
          select: { status: true },
        })
      ).status,
      "CANCELLED",
    );

    const alicePresentation = await db.userPresentation.findUniqueOrThrow({
      where: { username: usernames[0] },
      select: { userId: true },
    });
    const bobPresentation = await db.userPresentation.findUniqueOrThrow({
      where: { username: usernames[1] },
      select: { userId: true },
    });
    const aliceHistory = await call(alice, "/api/v1/arena/challenges");
    const bobHistory = await call(bob, "/api/v1/arena/challenges");
    assert.equal(aliceHistory.status, 200);
    assert.equal(bobHistory.status, 200);
    assert.ok(
      (await db.arenaChallenge.count({
        where: {
          OR: [
            { challengerUserId: alicePresentation.userId },
            { challengedUserId: alicePresentation.userId },
          ],
        },
      })) >= 3,
    );
    assert.ok(
      (await db.arenaChallenge.count({
        where: {
          OR: [
            { challengerUserId: bobPresentation.userId },
            { challengedUserId: bobPresentation.userId },
          ],
        },
      })) >= 3,
    );
    await db.user.delete({ where: { id: alicePresentation.userId } });
    assert.equal(
      await db.arenaChallenge.count({
        where: {
          OR: [
            { challengerUserId: alicePresentation.userId },
            { challengedUserId: alicePresentation.userId },
          ],
        },
      }),
      0,
    );
  } finally {
    const credentials = await db.webCredential.findMany({
      where: { loginUsername: { in: usernames } },
      select: { userId: true },
    });
    await db.user.deleteMany({ where: { id: { in: credentials.map(({ userId }) => userId) } } });
    server.close();
  }
});
