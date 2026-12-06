import assert from "node:assert/strict";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../../apps/api/src/bootstrap/app.js";
import { createContainer } from "../../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride integration tests");

export const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
export const db = getDatabaseClient();

export interface TestUser {
  readonly cookie: string;
  readonly userId: string;
  readonly username: string;
}

export async function withServer<T>(run: (base: string) => Promise<T>): Promise<T> {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export async function register(base: string, username: string): Promise<TestUser> {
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
  return { cookie: cookie.split(";")[0]!, userId: credential.userId, username };
}

export function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

export function call(
  base: string,
  user: TestUser | null,
  path: string,
  method = "GET",
  body?: unknown,
) {
  return fetch(`${base}${path}`, {
    method,
    headers: user
      ? headers(user.cookie)
      : { origin: config.WEB_ORIGIN, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export function minutesFromNow(minutes: number) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export async function createRide(
  base: string,
  user: TestUser,
  label: string,
  audience: unknown = { scope: "GLOBAL" },
) {
  const response = await call(base, user, "/api/v1/rides/requests", "POST", {
    context: "GENERAL",
    destination: { type: "CUSTOM", customDestinationLabel: label },
    pickupAreaLabel: `${label} area`,
    pickupLocation: { label: "Private gate", latitude: 36.81, longitude: 10.18 },
    desiredDepartureAt: minutesFromNow(120),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    expiresAt: minutesFromNow(90),
    note: "Private note.",
    audience,
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

export async function errorCode(response: Response): Promise<string | undefined> {
  return ((await response.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
}

export async function createAthletesCommunity(base: string, founder: TestUser, name: string) {
  const response = await call(base, founder, "/api/v1/athletes", "POST", {
    name,
    sport: "RUNNING",
    visibility: "PUBLIC",
    joinPolicy: "OPEN",
  });
  assert.equal(response.status, 201);
  return ((await response.json()) as { id: string }).id;
}

export async function addAthletesMember(
  base: string,
  founder: TestUser,
  id: string,
  member: TestUser,
) {
  const response = await call(base, founder, `/api/v1/athletes/${id}/members`, "POST", {
    username: member.username,
  });
  assert.ok(response.status === 200 || response.status === 201, `add member ${response.status}`);
}

/**
 * Holds row locks inside a real PostgreSQL transaction so a test can decide the order in which
 * two real writers meet. `release()` commits, letting every blocked writer proceed.
 */
export async function holdLocks(
  lock: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<void>,
): Promise<{ release: () => Promise<void> }> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const lockedPromise = new Promise<void>((resolve) => (locked = resolve));
  const done = db.$transaction(
    async (tx) => {
      await lock(tx);
      locked();
      await released;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  await lockedPromise;
  return {
    release: async () => {
      release();
      await done;
    },
  };
}

/** Waits until at least `count` database sessions are blocked on a lock. */
export async function waitForBlocked(count: number, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await db.$queryRaw<Array<{ blocked: bigint }>>`
      SELECT count(*)::bigint AS blocked FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (Number(rows[0]?.blocked ?? 0) >= count) return;
    assert.ok(Date.now() < deadline, `timed out waiting for ${count} blocked session(s)`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
