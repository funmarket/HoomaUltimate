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

test("private Arena enrollment isolates reads, updates and withdrawal across two accounts", async () => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  const db = getDatabaseClient();
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`arena_a_${suffix}`, `arena_b_${suffix}`];

  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { "content-type": "application/json", origin: config.WEB_ORIGIN };

    async function register(username: string) {
      const response = await fetch(`${base}/api/public/v1/auth/register`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          loginUsername: username,
          password: "correct horse battery staple",
          displayUsername: username,
          displayName: username,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      assert.ok(cookie);
      return cookie;
    }

    async function enroll(cookie: string, method = "GET", body?: unknown) {
      const response = await fetch(`${base}/api/v1/arena/enrollment`, {
        method,
        headers: { ...headers, cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return response.json();
    }

    const [first, second] = await Promise.all(usernames.map(register));
    const empty = {
      enrolled: false,
      nickname: null,
      sports: [],
      shown: false,
      photoUrl: null,
      updatedAt: null,
    };
    const firstSaved = await enroll(first, "PUT", {
      privateConsent: true,
      over16: true,
      nickname: "  Amine  ",
      sports: ["RUNNING", "TENNIS"],
    });
    assert.equal(firstSaved.nickname, "Amine");
    assert.deepEqual(firstSaved.sports, ["RUNNING", "TENNIS"]);
    assert.deepEqual(await enroll(second), empty);

    const secondSaved = await enroll(second, "PUT", {
      privateConsent: true,
      over16: true,
      nickname: "Nadia",
      sports: ["SWIMMING"],
    });
    assert.equal(secondSaved.nickname, "Nadia");
    assert.deepEqual(secondSaved.sports, ["SWIMMING"]);
    assert.deepEqual(await enroll(first), firstSaved);
    assert.deepEqual(await enroll(second), secondSaved);

    for (let attempt = 0; attempt < 2; attempt++) {
      const joined = await fetch(`${base}/api/v1/me/profile/identities/athlete`, {
        method: "POST",
        headers: { cookie: first, origin: config.WEB_ORIGIN },
      });
      assert.equal(joined.status, 200);
      assert.deepEqual(((await joined.json()) as { identities: string[] }).identities, ["ATHLETE"]);
    }

    assert.deepEqual(await enroll(first, "DELETE"), empty);
    assert.deepEqual(await enroll(first), empty);
    assert.deepEqual(await enroll(second), secondSaved);
  } finally {
    server.close();
    const credentials = await db.webCredential.findMany({
      where: { loginUsername: { in: usernames } },
      select: { userId: true },
    });
    await db.user.deleteMany({ where: { id: { in: credentials.map(({ userId }) => userId) } } });
  }
});
