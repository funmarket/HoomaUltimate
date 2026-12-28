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

/** Every challenge has an exact time: two days from now unless a test says otherwise. */
const later = new Date(Date.now() + 2 * 86_400_000).toISOString();

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();
const pushUps = {
  over16: true,
  ruleSet: "PUSH_UPS_60_SECONDS_V1",
  amount: null,
  startsAt: later,
  place: null,
};
const json = { "content-type": "application/json", origin: config.WEB_ORIGIN };

test("two participants complete, refuse, pause and read private Arena challenge history", async () => {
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
        over16: true,
        nickname: "Arena name",
        sports: ["GYM_FITNESS"],
      });
    assert.equal((await enroll(alice)).status, 200);
    assert.equal((await enroll(bob)).status, 200);

    const created = await call(alice, "/api/v1/arena/challenges", "POST", {
      ...pushUps,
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
        ...pushUps,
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

    const report = async (
      cookie: string,
      id: string,
      challengerScore: number,
      challengedScore: number,
    ) => {
      // A score is taken only once the start has come.
      await db.arenaChallenge.updateMany({
        where: { id, startsAt: { gt: new Date() } },
        data: { startsAt: new Date() },
      });
      return call(cookie, `/api/v1/arena/challenges/${id}/results`, "POST", {
        challengerScore,
        challengedScore,
      });
    };
    const answer = (cookie: string, id: string, correct = true) =>
      call(cookie, `/api/v1/arena/challenges/${id}/results/answer`, "POST", {
        revision: 1,
        correct,
      });
    const proposed = await report(alice, challenge.id, 24, 24);
    assert.equal(proposed.status, 200, await proposed.clone().text());
    const pending = (await proposed.json()) as {
      resultProposals: Array<{ revision: number; status: string }>;
    };
    assert.equal(pending.resultProposals[0]?.revision, 1);
    assert.equal(pending.resultProposals[0]?.status, "PENDING_CONFIRMATION");
    const confirmed = await answer(bob, challenge.id);
    assert.equal(confirmed.status, 200, await confirmed.clone().text());
    assert.equal(((await confirmed.json()) as { status: string }).status, "COMPLETED");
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
      viewerBestScore: 24,
      opponentBestScore: 24,
    });

    const second = await call(alice, "/api/v1/arena/challenges", "POST", {
      ...pushUps,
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
    assert.equal((await report(bob, secondId, 22, 20)).status, 409);
    assert.equal((await enroll(alice)).status, 200);
    assert.equal((await report(bob, secondId, 22, 20)).status, 200);
    const disputed = await answer(alice, secondId, false);
    assert.equal(disputed.status, 200);
    assert.equal(((await disputed.json()) as { status: string }).status, "DISPUTED");

    const third = await call(bob, "/api/v1/arena/challenges", "POST", {
      ...pushUps,
      username: usernames[0],
    });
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
      ...pushUps,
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
    assert.equal((await report(alice, rematchId, 31, 29)).status, 200);
    assert.equal((await answer(bob, rematchId)).status, 200);
    const aliceRivalry = await call(alice, `/api/v1/arena/challenges/${challenge.id}/rivalry`);
    assert.equal(aliceRivalry.status, 200);
    const aliceRecord = (await aliceRivalry.json()) as {
      meetings: number;
      wins: number;
      draws: number;
      losses: number;
      viewerBestScore: number;
      opponentBestScore: number;
    };
    assert.deepEqual(aliceRecord, {
      meetings: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      viewerBestScore: 31,
      opponentBestScore: 29,
    });
    const bobRivalry = await call(bob, `/api/v1/arena/challenges/${rematchId}/rivalry`);
    assert.equal(bobRivalry.status, 200);
    assert.deepEqual(await bobRivalry.json(), {
      ...aliceRecord,
      wins: 0,
      losses: 1,
      viewerBestScore: 29,
      opponentBestScore: 31,
    });

    const reverseChallenge = await call(bob, "/api/v1/arena/challenges", "POST", {
      ...pushUps,
      username: usernames[0],
    });
    assert.equal(reverseChallenge.status, 201);
    const reverseId = ((await reverseChallenge.json()) as { id: string }).id;
    assert.equal(
      (await call(alice, `/api/v1/arena/challenges/${reverseId}/accept`, "POST")).status,
      200,
    );
    assert.equal((await report(bob, reverseId, 35, 40)).status, 200);
    assert.equal((await answer(alice, reverseId)).status, 200);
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
      viewerBestScore: 40,
      opponentBestScore: 35,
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

test("athletes agree on a run or a fight, and each is won by its own rule", async () => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`agree_a_${suffix}`, `agree_b_${suffix}`] as const;
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    const send = (path: string, method: string, body?: unknown, cookie = "") =>
      fetch(`${base}${path}`, {
        method,
        headers: { ...json, cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    async function join(username: string, sports: string[]) {
      const registered = await send("/api/public/v1/auth/register", "POST", {
        loginUsername: username,
        password: "correct horse battery staple",
        displayUsername: username,
        displayName: username,
      });
      assert.equal(registered.status, 201, await registered.clone().text());
      const cookie = registered.headers.get("set-cookie")!.split(";")[0]!;
      const enrolled = await send(
        "/api/v1/arena/enrollment",
        "PUT",
        { privateConsent: true, over16: true, sports },
        cookie,
      );
      assert.equal(enrolled.status, 200, await enrolled.clone().text());
      return cookie;
    }
    const path = "/api/v1/arena/challenges";
    const alice = await join(usernames[0], ["RUNNING", "BOXING", "MMA"]);
    const bob = await join(usernames[1], ["RUNNING", "BOXING"]);
    const propose = (input: object) =>
      send(path, "POST", { username: usernames[1], startsAt: later, place: null, ...input }, alice);

    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const passed = new Date(Date.now() - 60_000).toISOString();
    const late = await propose({ over16: true, ruleSet: "RUN_V1", amount: 5000, startsAt: passed });
    assert.equal(late.status, 400);

    // Only the offered distances and rounds; neither athlete needs to have picked the activity.
    assert.equal((await propose({ over16: true, ruleSet: "RUN_V1", amount: 1234 })).status, 400);
    assert.equal((await propose({ over16: true, ruleSet: "RUN_V1", amount: null })).status, 400);
    assert.equal(
      (await propose({ over16: true, ruleSet: "PUSH_UPS_60_SECONDS_V1", amount: 5 })).status,
      400,
    );
    assert.equal((await propose({ over16: true, ruleSet: "MMA_MATCH_V1", amount: 3 })).status, 201);

    async function play(
      input: object,
      scores: { challengerScore: number; challengedScore: number },
    ) {
      const created = await propose(input);
      assert.equal(created.status, 201, await created.clone().text());
      const { id } = (await created.json()) as { id: string };
      const seen = (await (await send(`${path}/${id}`, "GET", undefined, bob)).json()) as object;
      // The certification is asked, not kept.
      const kept = Object.fromEntries(Object.entries(input).filter(([key]) => key !== "over16"));
      assert.partialDeepStrictEqual(seen, kept);
      if ("startsAt" in input) assert.partialDeepStrictEqual(seen, { expiresAt: input.startsAt });
      assert.equal((await send(`${path}/${id}/accept`, "POST", undefined, bob)).status, 200);
      await db.arenaChallenge.update({ where: { id }, data: { startsAt: new Date() } });
      const result = await send(`${path}/${id}/results`, "POST", scores, alice);
      if (result.status !== 200) return { id, status: result.status };
      const answer = { revision: 1, correct: true };
      assert.equal((await send(`${path}/${id}/results/answer`, "POST", answer, bob)).status, 200);
      const rivalry = await send(`${path}/${id}/rivalry`, "GET", undefined, alice);
      return { id, status: 200, record: (await rivalry.json()) as object };
    }
    const run = (challengerScore: number, challengedScore: number, amount = 5000) =>
      play(
        { over16: true, ruleSet: "RUN_V1", amount, startsAt: soon, place: "The lake" },
        { challengerScore, challengedScore },
      );

    // The faster time wins, and the best time is the lowest one.
    assert.partialDeepStrictEqual((await run(1500, 1600)).record, { meetings: 1, wins: 1 });
    assert.partialDeepStrictEqual((await run(1700, 1450)).record, {
      meetings: 2,
      wins: 1,
      losses: 1,
      viewerBestScore: 1500,
      opponentBestScore: 1450,
    });
    // Every meeting counts between the two; a best time only against the same distance.
    assert.partialDeepStrictEqual((await run(300, 200, 1000)).record, {
      meetings: 3,
      wins: 1,
      losses: 2,
      viewerBestScore: 300,
    });
    assert.equal((await run(0, 200)).status, 400);

    const fight = { over16: true, ruleSet: "BOXING_MATCH_V1", amount: 3 };
    assert.partialDeepStrictEqual(
      (await play(fight, { challengerScore: 0, challengedScore: 1 })).record,
      { meetings: 4, wins: 1, losses: 3 },
    );
    assert.equal((await play(fight, { challengerScore: 1, challengedScore: 1 })).status, 400);
  } finally {
    await db.user.deleteMany({
      where: { webCredential: { loginUsername: { in: [...usernames] } } },
    });
    server.close();
  }
});

test("anyone in Arena can challenge anyone in Arena, and an invitation can go back with another time", async () => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`counter_a_${suffix}`, `counter_b_${suffix}`, `counter_c_${suffix}`] as const;
  const path = "/api/v1/arena/challenges";
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const send = (url: string, method: string, body: unknown, cookie = "") =>
      fetch(`http://127.0.0.1:${address.port}${url}`, {
        method,
        headers: { ...json, cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    async function join(username: string, sports: string[]) {
      const registered = await send("/api/public/v1/auth/register", "POST", {
        loginUsername: username,
        password: "correct horse battery staple",
        displayUsername: username,
        displayName: username,
      });
      assert.equal(registered.status, 201, await registered.clone().text());
      const cookie = registered.headers.get("set-cookie")!.split(";")[0]!;
      const enrollment = { privateConsent: true, over16: true, nickname: null, sports };
      if (sports.length)
        assert.equal(
          (await send("/api/v1/arena/enrollment", "PUT", enrollment, cookie)).status,
          200,
        );
      return cookie;
    }
    const alice = await join(usernames[0], ["RUNNING", "BOXING"]);
    const bob = await join(usernames[1], ["RUNNING", "SWIMMING"]);
    const newcomer = await join(usernames[2], []);
    const propose = (cookie: string, username: string, input: object) =>
      send(path, "POST", { username, startsAt: later, place: null, ...input }, cookie);
    const refusal = async (response: Response) => {
      const { error } = (await response.json()) as { error: { code: string; message: string } };
      return { status: response.status, code: error.code, message: error.message };
    };
    const run = { over16: true, ruleSet: "RUN_V1", amount: 5000 };

    // Only somebody who never joined Arena is asked to, on either side.
    const own = await refusal(await propose(newcomer, usernames[1], run));
    assert.deepEqual([own.status, own.code], [409, "ARENA_SPORT_MISSING"]);
    const theirs = await refusal(await propose(alice, usernames[2], run));
    assert.deepEqual([theirs.status, theirs.code], [404, "ARENA_OPPONENT_UNAVAILABLE"]);

    // Neither of them added swimming, only one added boxing, and more can wait at once.
    for (const input of [
      { over16: true, ruleSet: "SWIM_V1", amount: 100 },
      { over16: true, ruleSet: "BOXING_MATCH_V1", amount: 3 },
      run,
    ]) {
      const extra = await propose(alice, usernames[1], input);
      assert.equal(extra.status, 201, await extra.clone().text());
      const { id } = (await extra.json()) as { id: string };
      assert.equal((await send(`${path}/${id}/accept`, "POST", undefined, bob)).status, 200);
    }
    const first = await propose(alice, usernames[1], run);
    assert.equal(first.status, 201, await first.clone().text());
    const invitation = (await first.json()) as { id: string };

    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const other = { startsAt: soon, place: "The lake" };
    const counter = (cookie: string, id: string, body: object = other) =>
      send(`${path}/${id}/counter`, "POST", body, cookie);
    const status = async (id: string) =>
      ((await (await send(`${path}/${id}`, "GET", undefined, alice)).json()) as { status: string })
        .status;
    const passed = new Date(Date.now() - 60_000).toISOString();
    assert.equal((await counter(alice, invitation.id)).status, 409, "not your own invitation");
    assert.equal((await counter(newcomer, invitation.id)).status, 409, "nor a stranger's");
    const nothing = { startsAt: null, place: null };
    assert.equal((await counter(bob, invitation.id, nothing)).status, 400);
    assert.equal((await counter(bob, invitation.id, { ...other, startsAt: passed })).status, 400);
    assert.equal(await status(invitation.id), "PENDING", "a refused suggestion changes nothing");

    const back = await counter(bob, invitation.id);
    assert.equal(back.status, 201, await back.clone().text());
    const suggestion = (await back.json()) as { id: string };
    assert.partialDeepStrictEqual(suggestion, {
      ruleSet: run.ruleSet,
      amount: run.amount,
      ...other,
      status: "PENDING",
      viewerRole: "CHALLENGER",
      expiresAt: soon,
      challenger: { username: usernames[1] },
      challenged: { username: usernames[0] },
    });
    assert.equal(await status(invitation.id), "DECLINED");
    assert.equal((await counter(bob, invitation.id)).status, 409, "answered once");
    const { userId: aliceId } = await db.userPresentation.findUniqueOrThrow({
      where: { username: usernames[0] },
      select: { userId: true },
    });
    const told = await db.outboxEvent.findMany({
      where: { topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC, aggregateId: suggestion.id },
    });
    assert.deepEqual(
      told.map(({ payload }) => {
        const { type, recipientUserId } = arenaChallengeNotificationSchema.parse(payload);
        return { type, recipientUserId };
      }),
      [{ type: "ARENA_CHALLENGE_RECEIVED", recipientUserId: aliceId }],
    );

    // Whoever answers at the same moment, exactly one answer counts.
    let open = suggestion.id;
    let [invited, sender] = [alice, bob];
    for (let turn = 0; turn < 8; turn++) {
      const rival = turn % 2 ? "cancel" : "accept";
      const [one, two] = await Promise.all([
        counter(invited, open),
        send(`${path}/${open}/${rival}`, "POST", undefined, rival === "cancel" ? sender : invited),
      ]);
      const label = `${rival} ${turn}: ${one.status} ${two.status}`;
      assert.deepEqual([one.status, two.status].sort(), one.ok ? [201, 409] : [200, 409], label);
      if (one.ok) {
        open = ((await one.json()) as { id: string }).id;
        [invited, sender] = [sender, invited];
      } else {
        const next = await propose(sender, usernames[sender === alice ? 1 : 0], run);
        assert.equal(next.status, 201, await next.clone().text());
        open = ((await next.json()) as { id: string }).id;
      }
      assert.equal(
        await db.arenaChallenge.count({
          where: {
            status: "PENDING",
            OR: [{ challengerUserId: aliceId }, { challengedUserId: aliceId }],
          },
        }),
        1,
        label,
      );
    }
  } finally {
    await db.user.deleteMany({
      where: { webCredential: { loginUsername: { in: [...usernames] } } },
    });
    server.close();
  }
});
