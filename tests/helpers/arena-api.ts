import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../../apps/api/src/bootstrap/app.js";
import { createContainer } from "../../apps/api/src/bootstrap/container.js";

export type Athlete = { cookie: string; username: string; userId: string };

/** The real API on a free port, with athletes made for one test file and removed after it. */
export async function startArena() {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: "integration-test-token",
  });
  const db = getDatabaseClient();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  if (!server.listening) await new Promise<void>((done) => server.once("listening", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api`;
  const suffix = randomUUID().slice(0, 8);

  const call = (who: Athlete | null, path: string, method = "GET", body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: config.WEB_ORIGIN,
        ...(who ? { cookie: who.cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  return {
    db,
    suffix,
    call,
    /** Expects success and reads the answer. */
    async read<T>(who: Athlete | null, path: string, method = "GET", body?: unknown): Promise<T> {
      const response = await call(who, path, method, body);
      assert.ok(response.ok, `${method} ${path}: ${await response.clone().text()}`);
      return (await response.json()) as T;
    },
    /** A new account, in Arena when it is given a sport. */
    async athlete(name: string, sports: readonly string[] = ["GYM_FITNESS"]): Promise<Athlete> {
      const username = `${name}_${suffix}`;
      const response = await call(null, "/public/v1/auth/register", "POST", {
        loginUsername: username,
        password: "correct horse battery staple",
        displayUsername: username,
        displayName: `Athlete ${name}`,
      });
      assert.equal(response.status, 201, await response.clone().text());
      const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
      const { userId } = await db.userPresentation.findUniqueOrThrow({ where: { username } });
      const who = { cookie, username, userId };
      if (sports.length) {
        const joined = await call(who, "/v1/arena/enrollment", "PUT", {
          privateConsent: true,
          over16: true,
          nickname: null,
          sports,
        });
        assert.equal(joined.status, 200, await joined.clone().text());
      }
      return who;
    },
    async close() {
      await db.user.deleteMany({ where: { presentation: { username: { endsWith: suffix } } } });
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}
