import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getDatabaseClient, PrismaClient } from "@hooma/database";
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
  const year = new Date().getUTCFullYear() + 1;
  const now = new Date(`${year}-12-08T12:00:00Z`);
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
    assert.equal(held.resetsAt.toISOString(), `${year}-12-11T05:00:00.000Z`);
    // Cleanup of bodies/metadata must never replenish the retained account quota.
    await cleanupExpiredWhistles(db, expiresAt);
    assert.equal((await repository.quota(user.id, new Date(held.resetsAt.getTime() - 1))).used, 11);
    assert.equal((await repository.quota(user.id, held.resetsAt)).used, 0);
    assert.equal(
      (await repository.quota(user.id, held.resetsAt)).resetsAt.toISOString(),
      `${year}-12-12T05:00:00.000Z`,
    );
    assert.equal(
      (await repository.quota(user.id, held.resetsAt, "Asia/Tokyo")).resetsAt.toISOString(),
      `${year}-12-12T15:00:00.000Z`,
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

test("quota migration preserves existing-user usage and historical expiry; probes rolling-writer compatibility", async (t) => {
  const schema = `quota_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set("schema", schema);
  url.searchParams.set("connection_limit", "1");
  const isolated = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  try {
    await isolated.$executeRawUnsafe('CREATE TABLE "User" ("id" TEXT PRIMARY KEY)');
    await isolated.$executeRawUnsafe(
      `CREATE TYPE "WhistleContextType" AS ENUM ('COMMUNITY', 'USER_DIRECT')`,
    );
    await isolated.$executeRawUnsafe(
      'CREATE TABLE "WhistleMetadata" ("id" TEXT PRIMARY KEY, "authorUserId" TEXT NOT NULL REFERENCES "User"("id"), "contextType" "WhistleContextType" NOT NULL, "contextId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL)',
    );
    await isolated.$executeRawUnsafe(
      `INSERT INTO "User" VALUES ('existing'), ('historical'), ('notices')`,
    );
    const now = new Date();
    const expiry = nextLocalMidnight(now, "UTC");
    await isolated.$executeRawUnsafe(
      `INSERT INTO "WhistleMetadata" SELECT 'old-' || n, 'existing', 'COMMUNITY', 'migration', $1::timestamp, $2::timestamp FROM generate_series(1,8) n`,
      now.toISOString(),
      expiry.toISOString(),
    );
    const historical = new Date(now.getTime() - 48 * 3600000).toISOString();
    await isolated.$executeRawUnsafe(
      `INSERT INTO "WhistleMetadata" VALUES ('history', 'historical', 'COMMUNITY', 'migration', $1::timestamp, $1::timestamp)`,
      historical,
    );
    await isolated.$executeRawUnsafe(
      `CREATE TYPE "UserNotificationContextType" AS ENUM ('USER_DIRECT', 'RIDE')`,
    );
    await isolated.$executeRawUnsafe(
      'CREATE TABLE "UserNotification" ("id" TEXT PRIMARY KEY, "type" TEXT NOT NULL, "contextType" "UserNotificationContextType" NOT NULL, "contextId" TEXT NOT NULL, "actorUserId" TEXT NOT NULL, "whistleId" TEXT, "expiresAt" TIMESTAMP(3))',
    );
    const noticeExpiry = nextLocalMidnight(now, "America/New_York").toISOString();
    await isolated.$executeRawUnsafe(
      `INSERT INTO "WhistleMetadata" VALUES ('notice-whistle', 'notices', 'USER_DIRECT', 'existing:notices', $1::timestamp, $2::timestamp)`,
      now.toISOString(),
      noticeExpiry,
    );
    await isolated.$executeRawUnsafe(
      `INSERT INTO "UserNotification" VALUES ('legacy', 'DIRECT_USER_WHISTLE', 'USER_DIRECT', 'existing:notices', 'notices', 'notice-whistle', NULL), ('orphan', 'DIRECT_USER_WHISTLE', 'USER_DIRECT', 'existing:notices', 'notices', 'absent', NULL)`,
    );
    await promisify(execFile)(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "db",
        "execute",
        "--schema",
        "packages/database/prisma",
        "--file",
        "packages/database/prisma/migrations/20261209000000_selected_response_notification_context/migration.sql",
      ],
      { env: { ...process.env, DATABASE_URL: url.toString() } },
    );
    const notices = await isolated.$queryRawUnsafe<Array<{ id: string; expiresAt: Date | null }>>(
      'SELECT "id", "expiresAt" FROM "UserNotification" ORDER BY "id"',
    );
    assert.equal(notices[0]!.expiresAt?.toISOString(), noticeExpiry);
    assert.equal(notices[1]!.expiresAt, null, "never invent expiry without original metadata");
    const guardPath = "packages/database/scripts/migrate-deploy.mjs";
    const guardedEnv = {
      ...process.env,
      DATABASE_URL: url.toString(),
      NODE_ENV: "production",
      CI: "",
      GITHUB_ACTIONS: "",
    };
    delete guardedEnv.HOOMA_WHISTLE_CUTOVER_ACK;
    delete guardedEnv.HOOMA_RIDE_M4_CUTOVER_ACK;
    const execute = promisify(execFile);
    await assert.rejects(
      execute(process.execPath, [guardPath], { env: guardedEnv }),
      (error: unknown) =>
        error instanceof Error &&
        /coordinated cutover/.test(String((error as Error & { stderr?: string }).stderr)),
    );
    await assert.rejects(
      execute(process.execPath, [guardPath], {
        env: { ...guardedEnv, HOOMA_WHISTLE_CUTOVER_ACK: "20261209000001_whistle_local_quota" },
      }),
      (error: unknown) =>
        error instanceof Error &&
        /20261213010000_ride_agreed_dropoff/.test(
          String((error as Error & { stderr?: string }).stderr),
        ),
    );
    assert.equal(
      (
        await isolated.$queryRawUnsafe<Array<{ name: string | null }>>(
          `SELECT to_regclass('"WhistleQuota"')::text AS name`,
        )
      )[0]!.name,
      null,
      "blocked pre-deploy must not start Prisma or write schema",
    );
    assert.equal(
      (
        await isolated.$queryRawUnsafe<Array<{ name: string | null }>>(
          `SELECT to_regclass('"WhistleQuota"')::text AS name`,
        )
      )[0]!.name,
      null,
      "read-only check must not apply migrations under the isolated test exception",
    );
    const migrationPath =
      "packages/database/prisma/migrations/20261209000001_whistle_local_quota/migration.sql";
    const migration = await readFile(migrationPath, "utf8");
    assert.match(migration, /BEGIN;[\s\S]*LOCK TABLE "WhistleMetadata"[\s\S]*COMMIT;/);
    await promisify(execFile)(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "db",
        "execute",
        "--schema",
        "packages/database/prisma",
        "--file",
        migrationPath,
      ],
      { env: { ...process.env, DATABASE_URL: url.toString() } },
    );
    await isolated.$executeRawUnsafe(
      'CREATE TABLE "_prisma_migrations" ("migration_name" TEXT NOT NULL, "finished_at" TIMESTAMP, "rolled_back_at" TIMESTAMP)',
    );
    await isolated.$executeRawUnsafe(
      `INSERT INTO "_prisma_migrations" VALUES
        ('20261209000001_whistle_local_quota', NULL, NULL),
        ('20261213010000_ride_agreed_dropoff', NULL, NULL)`,
    );
    await assert.rejects(
      execute(process.execPath, [guardPath, "--check"], { env: guardedEnv }),
      /Command failed/,
    );
    await isolated.$executeRawUnsafe(
      `UPDATE "_prisma_migrations" SET "finished_at" = CURRENT_TIMESTAMP`,
    );
    await execute(process.execPath, [guardPath, "--check"], { env: guardedEnv });
    await isolated.$executeRawUnsafe(
      `UPDATE "_prisma_migrations" SET "rolled_back_at" = CURRENT_TIMESTAMP`,
    );
    await assert.rejects(
      execute(process.execPath, [guardPath, "--check"], { env: guardedEnv }),
      /Command failed/,
    );
    const scopedMigration = await readFile(
      "packages/database/prisma/migrations/20261219000000_whistle_scoped_allowances/migration.sql",
      "utf8",
    );
    await isolated.$executeRawUnsafe(scopedMigration);
    const repository = new PrismaWhistleRepository(isolated);
    const initial = await repository.quota("existing", now);
    assert.equal(initial.used, 8);
    assert.deepEqual([initial.groupUsed, initial.privateUsed], [0, 0]);
    assert.equal(initial.resetsAt.toISOString(), expiry.toISOString());
    const oldRow = await isolated.$queryRawUnsafe<Array<{ expiresAt: Date }>>(
      `SELECT "expiresAt" FROM "WhistleMetadata" WHERE "id" = 'history'`,
    );
    assert.equal(oldRow[0]!.expiresAt.toISOString(), historical);
    assert.equal((await repository.quota("historical", now)).used, 0);
    // Probe the actual prior writer shape inside a rolled-back transaction. It knows nothing
    // about WhistleQuota; diagnostics must not be misrepresented as rolling-version acceptance.
    let rolling: { metadata: number; quota: number } | undefined;
    const rollback = new Error("rollback compatibility probe");
    await assert.rejects(
      isolated.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO "WhistleMetadata" VALUES ('old-runtime', 'existing', 'COMMUNITY', 'migration', $1::timestamp, $2::timestamp)`,
          now.toISOString(),
          expiry.toISOString(),
        );
        const rows = await tx.$queryRawUnsafe<Array<{ metadata: bigint; quota: number }>>(
          `SELECT (SELECT count(*) FROM "WhistleMetadata" WHERE "authorUserId" = 'existing') AS metadata, "used" AS quota FROM "WhistleQuota" WHERE "userId" = 'existing'`,
        );
        rolling = { metadata: Number(rows[0]!.metadata), quota: rows[0]!.quota };
        throw rollback;
      }),
      (error) => error === rollback,
    );
    t.diagnostic(
      `Mixed-version probe (rolled back): metadata usage=${rolling?.metadata}, canonical quota usage=${rolling?.quota}; quota synchronized=${rolling?.metadata === rolling?.quota}.`,
    );
    assert.equal((await repository.quota("existing", now)).used, 8);
    const adopted = await repository.quota("existing", now, "Africa/Tunis");
    assert.equal(adopted.used, 8);
    assert.ok(adopted.resetsAt >= expiry);
    for (let i = 0; i < 4; i++) {
      const row = await repository.createWithDailyQuota({
        id: `new-${i}`,
        authorUserId: "existing",
        contextType: "COMMUNITY",
        contextId: "migration",
        createdAt: now,
        expiresAt: nextLocalMidnight(now, "Africa/Tunis"),
        timeZone: "Africa/Tunis",
        dailyLimit: 11,
      });
      assert.equal(Boolean(row), i < 3);
    }
    assert.equal((await repository.quota("existing", now)).used, 11);
    assert.equal(
      (
        await isolated.$queryRawUnsafe<Array<{ expiresAt: Date }>>(
          `SELECT "expiresAt" FROM "WhistleMetadata" WHERE "id" = 'old-1'`,
        )
      )[0]!.expiresAt.toISOString(),
      expiry.toISOString(),
    );
  } finally {
    await isolated.$disconnect();
    await db.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  }
});

test("expiry after waiting for the account lock refuses without quota, metadata or intent changes", async () => {
  const user = await db.user.create({ data: {} });
  const repository = new PrismaWhistleRepository(db);
  const id = randomUUID();
  const now = new Date();
  await db.whistleQuota.create({
    data: {
      userId: user.id,
      timeZone: "UTC",
      used: 2,
      resetsAt: nextLocalMidnight(now, "UTC"),
    },
  });
  const before = await db.whistleQuota.findUniqueOrThrow({ where: { userId: user.id } });
  let release!: () => void;
  let acquired!: () => void;
  const holding = new Promise<void>((resolve) => {
    release = resolve;
  });
  const locked = new Promise<void>((resolve) => {
    acquired = resolve;
  });
  const blocker = db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      `whistle-quota:${user.id}`,
    );
    acquired();
    await holding;
  });
  try {
    await locked;
    const [clock] = await db.$queryRaw<
      Array<{ now: Date }>
    >`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
    const expiresAt = new Date(clock!.now.getTime() + 250);
    const pending = repository.createWithDailyQuota({
      id,
      authorUserId: user.id,
      contextType: "USER_DIRECT",
      contextId: "expiry-review",
      createdAt: now,
      expiresAt,
      timeZone: "Africa/Tunis",
      dailyLimit: 11,
      notificationRecipientUserId: "expiry-peer",
    });
    const refusal = assert.rejects(pending, { code: "WHISTLE_SEND_EXPIRED" });
    // Hold the real account lock until the database clock passes the immutable deadline.
    for (;;) {
      const [current] = await db.$queryRaw<
        Array<{ now: Date }>
      >`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
      if (current!.now >= expiresAt) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    release();
    await blocker;
    await refusal;
    assert.deepEqual(
      await db.whistleQuota.findUniqueOrThrow({ where: { userId: user.id } }),
      before,
    );
    assert.equal(await db.whistleMetadata.count({ where: { id } }), 0);
    assert.equal(
      await db.outboxEvent.count({ where: { payload: { path: ["whistleId"], equals: id } } }),
      0,
    );
  } finally {
    release();
    await blocker;
    await db.outboxEvent.deleteMany({ where: { payload: { path: ["whistleId"], equals: id } } });
    await db.user.delete({ where: { id: user.id } });
  }
});
