import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import type { Prisma } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createArenaChallengeNotificationHandler } from "../apps/worker/src/notifications/arena-challenge-notification.js";
import {
  ARENA_CHALLENGE_NOTIFICATION_TOPIC,
  arenaChallengeNotificationSchema,
  type ArenaChallengeNotification,
} from "@hooma/contracts/notifications";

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
    async function assertNotice(
      challengeId: string,
      type: ArenaChallengeNotification["type"],
      actorUserId: string,
      recipientUserId: string,
    ) {
      const events = await db.outboxEvent.findMany({
        where: {
          topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
          aggregateId: challengeId,
          payload: { path: ["type"], equals: type },
        },
      });
      assert.equal(events.length, 1, type);
      const [event] = events;
      assert.ok(event);
      const payload = arenaChallengeNotificationSchema.parse(event.payload);
      assert.equal(payload.recipientUserId, recipientUserId, type);
      assert.equal(payload.actorUserId, actorUserId, type);

      await createArenaChallengeNotificationHandler(db)({
        id: event.id,
        topic: event.topic,
        payload: event.payload as Prisma.JsonValue,
      });
      assert.deepEqual(
        await db.userNotification.findMany({
          where: { contextType: "ARENA", contextId: challengeId, type },
          select: { actorUserId: true, recipientUserId: true },
        }),
        [{ actorUserId, recipientUserId }],
        type,
      );
    }

    const [alicePresentation, bobPresentation] = await Promise.all(
      usernames.slice(0, 2).map((username) =>
        db.userPresentation.findUniqueOrThrow({
          where: { username },
          select: { userId: true },
        }),
      ),
    );
    assert.ok(alicePresentation && bobPresentation);
    const aliceId = alicePresentation.userId;
    const bobId = bobPresentation.userId;
    await assertNotice(challenge.id, "ARENA_CHALLENGE_RECEIVED", aliceId, bobId);

    const accept = await call(bob, `/api/v1/arena/challenges/${challenge.id}/accept`, "POST");
    assert.equal(accept.status, 200, await accept.clone().text());
    assert.equal(((await accept.json()) as { status: string }).status, "ACCEPTED");
    await assertNotice(challenge.id, "ARENA_CHALLENGE_ACCEPTED", bobId, aliceId);

    const pendingTransitions = [
      {
        action: "decline",
        cookie: bob,
        actorId: bobId,
        recipientId: aliceId,
        type: "ARENA_CHALLENGE_DECLINED",
      },
      {
        action: "cancel",
        cookie: alice,
        actorId: aliceId,
        recipientId: bobId,
        type: "ARENA_CHALLENGE_CANCELLED",
      },
    ] as const;
    for (const { action, cookie, actorId, recipientId, type } of pendingTransitions) {
      const newChallenge = await call(alice, "/api/v1/arena/challenges", "POST", {
        username: usernames[1],
      });
      assert.equal(newChallenge.status, 201, await newChallenge.clone().text());
      const { id } = (await newChallenge.json()) as { id: string };
      const path = `/api/v1/arena/challenges/${id}/${action}`;
      assert.equal((await call(stranger, path, "POST")).status, 409);
      const transition = await call(cookie, path, "POST");
      assert.equal(transition.status, 200, await transition.clone().text());
      assert.equal((await call(cookie, path, "POST")).status, 409);
      await assertNotice(id, type, actorId, recipientId);
    }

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
    const confirmedBody = (await confirmed.json()) as {
      status: string;
      resultProposals: Array<{ respondedAt: string | null }>;
    };
    assert.equal(confirmedBody.status, "COMPLETED");
    assert.equal((await call(alice, `/api/v1/arena/challenges/${challenge.id}`)).status, 200);
    assert.equal(
      (await call(stranger, `/api/v1/arena/challenges/${challenge.id}/rivalry`)).status,
      404,
    );
    const firstRivalry = await call(alice, `/api/v1/arena/challenges/${challenge.id}/rivalry`);
    assert.equal(firstRivalry.status, 200, await firstRivalry.clone().text());
    assert.deepEqual(await firstRivalry.json(), {
      meetings: 1,
      wins: 0,
      draws: 1,
      losses: 0,
      viewerBestRepetitions: 24,
      opponentBestRepetitions: 24,
      latestViewerRepetitions: 24,
      latestOpponentRepetitions: 24,
      latestConfirmedAt: confirmedBody.resultProposals.at(-1)?.respondedAt,
    });

    const second = await call(alice, "/api/v1/arena/challenges", "POST", {
      username: usernames[1],
    });
    assert.equal(second.status, 201);
    const secondId = ((await second.json()) as { id: string }).id;
    assert.equal((await call(alice, `/api/v1/arena/challenges/${secondId}/rivalry`)).status, 409);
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
    assert.equal((await enroll(bob)).status, 200);

    const rematch = await call(alice, "/api/v1/arena/challenges", "POST", {
      username: usernames[1],
    });
    assert.equal(rematch.status, 201, await rematch.clone().text());
    const rematchId = ((await rematch.json()) as { id: string }).id;
    await assertNotice(rematchId, "ARENA_CHALLENGE_RECEIVED", aliceId, bobId);
    assert.equal(
      (await call(bob, `/api/v1/arena/challenges/${rematchId}/accept`, "POST")).status,
      200,
    );
    await assertNotice(rematchId, "ARENA_CHALLENGE_ACCEPTED", bobId, aliceId);
    assert.equal(
      (
        await call(alice, `/api/v1/arena/challenges/${rematchId}/results`, "POST", {
          challengerRepetitions: 31,
          challengedRepetitions: 29,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(bob, `/api/v1/arena/challenges/${rematchId}/results/1/respond`, "POST", {
          action: "CONFIRM",
        })
      ).status,
      200,
    );
    const aliceRivalry = await call(alice, `/api/v1/arena/challenges/${challenge.id}/rivalry`);
    assert.equal(aliceRivalry.status, 200);
    const aliceRecord = (await aliceRivalry.json()) as {
      meetings: number;
      wins: number;
      draws: number;
      losses: number;
      viewerBestRepetitions: number;
      opponentBestRepetitions: number;
      latestViewerRepetitions: number;
      latestOpponentRepetitions: number;
      latestConfirmedAt: string;
    };
    assert.deepEqual(aliceRecord, {
      meetings: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      viewerBestRepetitions: 31,
      opponentBestRepetitions: 29,
      latestViewerRepetitions: 31,
      latestOpponentRepetitions: 29,
      latestConfirmedAt: aliceRecord.latestConfirmedAt,
    });
    const bobRivalry = await call(bob, `/api/v1/arena/challenges/${rematchId}/rivalry`);
    assert.equal(bobRivalry.status, 200);
    assert.deepEqual(await bobRivalry.json(), {
      ...aliceRecord,
      wins: 0,
      losses: 1,
      viewerBestRepetitions: 29,
      opponentBestRepetitions: 31,
      latestViewerRepetitions: 29,
      latestOpponentRepetitions: 31,
    });

    const reverseChallenge = await call(bob, "/api/v1/arena/challenges", "POST", {
      username: usernames[0],
    });
    assert.equal(reverseChallenge.status, 201);
    const reverseId = ((await reverseChallenge.json()) as { id: string }).id;
    assert.equal(
      (await call(alice, `/api/v1/arena/challenges/${reverseId}/accept`, "POST")).status,
      200,
    );
    assert.equal(
      (
        await call(bob, `/api/v1/arena/challenges/${reverseId}/results`, "POST", {
          challengerRepetitions: 35,
          challengedRepetitions: 40,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(alice, `/api/v1/arena/challenges/${reverseId}/results/1/respond`, "POST", {
          action: "CONFIRM",
        })
      ).status,
      200,
    );
    const aliceReverseRecord = await call(
      alice,
      `/api/v1/arena/challenges/${challenge.id}/rivalry`,
    );
    assert.equal(aliceReverseRecord.status, 200);
    assert.deepEqual(await aliceReverseRecord.json(), {
      meetings: 3,
      wins: 2,
      draws: 1,
      losses: 0,
      viewerBestRepetitions: 40,
      opponentBestRepetitions: 35,
      latestViewerRepetitions: 40,
      latestOpponentRepetitions: 35,
      latestConfirmedAt: (
        await db.arenaChallengeResultProposal.findFirstOrThrow({
          where: { challengeId: reverseId, status: "CONFIRMED" },
          select: { respondedAt: true },
        })
      ).respondedAt?.toISOString(),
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
