import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { settleClosedArenaVotes } from "../apps/worker/src/arena/arena-live-vote.js";
import { createArenaLiveNotificationHandler } from "../apps/worker/src/notifications/arena-live-notification.js";

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

test("two athletes put their own streams on a public challenge anyone can watch", async () => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`live_a_${suffix}`, `live_b_${suffix}`];
  const fans = [1, 2, 3, 4].map((n) => `live_f${n}_${suffix}`);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { origin: config.WEB_ORIGIN, "content-type": "application/json" };
    async function register(username: string) {
      const response = await fetch(`${base}/api/public/v1/auth/register`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          loginUsername: username,
          password: "correct horse battery staple",
          displayUsername: username,
          displayName: `Gladiator ${username}`,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      return response.headers.get("set-cookie")!.split(";")[0]!;
    }
    const [alice, bob] = (await Promise.all(usernames.map(register))) as [string, string];
    const [first, second, third, member] = (await Promise.all(fans.map(register))) as [
      string,
      string,
      string,
      string,
    ];
    const call = (cookie: string, path: string, method = "GET", body?: unknown) =>
      fetch(`${base}/api/v1${path}`, {
        method,
        headers: { ...headers, cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const watch = (id: string) => fetch(`${base}/api/public/v1/arena/challenges/${id}/live`);
    for (const cookie of [alice, bob, member]) {
      const enrolled = await call(cookie, "/arena/enrollment", "PUT", {
        privateConsent: true,
        nickname: null,
        sports: ["GYM_FITNESS"],
      });
      assert.equal(enrolled.status, 200);
    }
    const created = await call(alice, "/arena/challenges", "POST", {
      ruleSet: "PUSH_UPS_60_SECONDS_V1",
      amount: null,
      startsAt: null,
      place: "A private courtyard",
      username: usernames[1],
      visibility: "PUBLIC",
    });
    assert.equal(created.status, 201, await created.clone().text());
    const { id } = (await created.json()) as { id: string };
    const stream = `/arena/challenges/${id}/stream`;
    const link = { link: "https://youtu.be/dQw4w9WgXcQ" };
    assert.equal((await call(alice, stream, "PUT", link)).status, 409, "not accepted yet");
    assert.equal((await watch(id)).status, 404);
    const accept = { visibility: "PUBLIC" };
    assert.equal((await call(bob, `/arena/challenges/${id}/accept`, "POST", accept)).status, 200);

    assert.equal((await call("", stream, "PUT", link)).status, 401);
    assert.equal((await call(alice, stream, "PUT", { link: "https://vimeo.com/1" })).status, 400);
    assert.equal((await call(alice, stream, "PUT", link)).status, 200);
    assert.equal((await call(alice, `${stream}/live`, "POST")).status, 200);
    const twitch = { link: "https://www.twitch.tv/some_channel" };
    assert.equal((await call(bob, stream, "PUT", twitch)).status, 200);
    assert.equal((await call(bob, `${stream}/live`, "POST")).status, 200);

    const seen = await watch(id);
    assert.equal(seen.status, 200);
    assert.equal(seen.headers.get("cache-control"), "no-store");
    const body = await seen.text();
    assert.ok(!body.includes("courtyard"), "the place is never public");
    const view = JSON.parse(body) as { streams: { role: string; ref: string }[] };
    assert.deepEqual(
      view.streams.map(({ role, ref }) => [role, ref]),
      [
        ["CHALLENGER", "dQw4w9WgXcQ"],
        ["CHALLENGED", "some_channel"],
      ],
    );

    const listed = async () => {
      const response = await fetch(`${base}/api/public/v1/arena/live`);
      const { items } = (await response.json()) as { items: { id: string }[] };
      return items.some((item) => item.id === id);
    };
    assert.ok(await listed(), "anyone can find it while it is live");

    // Arena members of the sport are told once; other accounts are not.
    const announced = await db.outboxEvent.findFirstOrThrow({
      where: { aggregateId: id, topic: "arena.live.notification.requested" },
    });
    const announce = createArenaLiveNotificationHandler(db);
    await announce(announced as never);
    await announce(announced as never);
    const told = await db.userNotification.findMany({
      where: { contextId: id, type: "ARENA_CHALLENGE_LIVE" },
      select: { recipient: { select: { webCredential: { select: { loginUsername: true } } } } },
    });
    const names = told.map((row) => row.recipient.webCredential?.loginUsername);
    assert.ok(names.includes(fans[3]) && names.includes(usernames[1]));
    assert.ok(!names.includes(fans[0]) && !names.includes(usernames[0]));
    assert.equal(new Set(names).size, names.length);

    assert.equal((await call(bob, stream, "DELETE")).status, 409, "voting has started");
    const vote = `/arena/challenges/${id}/vote`;
    assert.equal((await call(alice, vote, "PUT", { choice: "CHALLENGER" })).status, 409);
    for (const cookie of [first, second, third]) {
      assert.equal((await call(cookie, vote, "PUT", { choice: "CHALLENGER" })).status, 200);
    }
    assert.equal((await call(third, vote, "PUT", { choice: "CHALLENGED" })).status, 200);
    for (const cookie of [alice, bob]) {
      assert.equal((await call(cookie, `${stream}/finished`, "POST")).status, 200);
    }
    assert.ok(!(await listed()), "finished is no longer live");

    await db.arenaChallenge.update({ where: { id }, data: { voteClosesAt: new Date() } });
    assert.equal((await call(first, vote, "PUT", { choice: "CHALLENGED" })).status, 409);
    await settleClosedArenaVotes(db);
    const decided = (await (await watch(id)).json()) as { vote: Record<string, unknown> };
    assert.deepEqual(
      [decided.vote.challenger, decided.vote.challenged, decided.vote.winner, decided.vote.open],
      [2, 1, "CHALLENGER", false],
    );
    const stored = await db.arenaChallenge.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([stored.status, stored.resolution], ["COMPLETED", "CROWD_VOTE"]);

    assert.equal((await call(alice, `/arena/challenges/${id}/make-private`, "POST")).status, 200);
    assert.equal((await watch(id)).status, 404, "private takes the page down");
  } finally {
    await db.webCredential
      .findMany({ where: { loginUsername: { in: [...usernames, ...fans] } } })
      .then((rows) => db.user.deleteMany({ where: { id: { in: rows.map((row) => row.userId) } } }));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
