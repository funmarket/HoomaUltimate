import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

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
    const call = (cookie: string, path: string, method = "GET", body?: unknown) =>
      fetch(`${base}/api/v1${path}`, {
        method,
        headers: { ...headers, cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const watch = (id: string) => fetch(`${base}/api/public/v1/arena/challenges/${id}/live`);
    for (const cookie of [alice, bob]) {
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

    assert.equal((await call(bob, stream, "DELETE")).status, 200);
    assert.equal(await db.arenaChallengeStream.count({ where: { challengeId: id } }), 1);
    assert.equal((await call(alice, `/arena/challenges/${id}/make-private`, "POST")).status, 200);
    assert.equal((await watch(id)).status, 404, "private takes the page down");
  } finally {
    await db.webCredential
      .findMany({ where: { loginUsername: { in: usernames } } })
      .then((rows) => db.user.deleteMany({ where: { id: { in: rows.map((row) => row.userId) } } }));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
