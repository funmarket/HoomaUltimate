import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { Prisma, getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Whistle integration tests");
if (!redisUrl) throw new Error("REDIS_URL is required for Whistle integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

function encodeRedis(parts: readonly string[]): string {
  return `*${parts.length}\r\n${parts.map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join("")}`;
}

async function redisCommand(parts: readonly string[]): Promise<string | number | null> {
  const url = new URL(redisUrl!);
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: url.hostname, port: Number(url.port || 6379) });
    let buffer = Buffer.alloc(0);
    socket.once("error", reject);
    socket.once("connect", () => socket.write(encodeRedis(parts)));
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const prefix = String.fromCharCode(buffer[0] ?? 0);
      const lineEnd = buffer.indexOf("\r\n");
      if (lineEnd < 0) return;
      const line = buffer.subarray(1, lineEnd).toString("utf8");
      if (prefix === "+") {
        socket.end();
        resolve(line);
        return;
      }
      if (prefix === ":") {
        socket.end();
        resolve(Number(line));
        return;
      }
      if (prefix === "-") {
        socket.destroy();
        reject(new Error(line));
        return;
      }
      if (prefix === "$") {
        const length = Number(line);
        if (length === -1) {
          socket.end();
          resolve(null);
          return;
        }
        const start = lineEnd + 2;
        if (buffer.length < start + length + 2) return;
        socket.end();
        resolve(buffer.subarray(start, start + length).toString("utf8"));
      }
    });
  });
}

async function resetDatabase() {
  await db.$executeRaw(Prisma.sql`DELETE FROM "WhistleMetadata"`);
  await db.eventChatMessage.deleteMany();
  await db.eventChatRoom.deleteMany();
  await db.eventCheckIn.deleteMany();
  await db.formationSlot.deleteMany();
  await db.formation.deleteMany();
  await db.eventRsvp.deleteMany();
  await db.playEventDetails.deleteMany();
  await db.event.deleteMany();
  await db.teamGame.deleteMany();
  await db.teamChallengeMessage.deleteMany();
  await db.teamChallenge.deleteMany();
  await db.teamLineupSlot.deleteMany();
  await db.teamLineup.deleteMany();
  await db.teamCapabilityGrant.deleteMany();
  await db.teamResponsibilityAssignment.deleteMany();
  await db.teamPlayer.deleteMany();
  await db.team.deleteMany();
  await db.communityMembership.deleteMany();
  await db.community.deleteMany();
  await db.webSession.deleteMany();
  await db.webCredential.deleteMany();
  await db.telegramIdentity.deleteMany();
  await db.platformRoleAssignment.deleteMany();
  await db.outboxEvent.deleteMany();
  await db.auditLog.deleteMany();
  await db.userPresentation.deleteMany();
  await db.userSanction.deleteMany();
  await db.user.deleteMany();
  await redisCommand(["FLUSHDB"]);
}

async function register(base: string, username: string) {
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
  return { cookie, userId: credential.userId };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

async function createCommunity(base: string, cookie: string) {
  const response = await fetch(`${base}/api/v1/communities`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({ name: "Whistle HOOMA", city: "Tunis", houma: "Test" }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function joinCommunity(base: string, cookie: string, communityId: string) {
  const response = await fetch(`${base}/api/v1/communities/${communityId}/join`, {
    method: "POST",
    headers: headers(cookie),
  });
  assert.equal(response.status, 201);
}

async function sendWhistle(base: string, cookie: string, communityId: string, body: string) {
  return fetch(`${base}/api/v1/whistles/contexts/COMMUNITY/${communityId}`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({ body }),
  });
}

function utcMidnightAfter(value: string): string {
  const date = new Date(value);
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  ).toISOString();
}

test("HOOMA-G uses the existing shared Whistle quota, expiry and private delivery", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "whistle_founder");
    const member = await register(base, "whistle_member");
    const concurrent = await register(base, "whistle_concurrent");
    const unicodeMember = await register(base, "whistle_unicode");
    const outsider = await register(base, "whistle_outsider");
    const community = await createCommunity(base, founder.cookie);
    const otherRoom = await createCommunity(base, founder.cookie);
    await joinCommunity(base, member.cookie, community.id);
    await joinCommunity(base, concurrent.cookie, community.id);
    await joinCommunity(base, concurrent.cookie, otherRoom.id);
    await joinCommunity(base, unicodeMember.cookie, community.id);

    const outsiderList = await fetch(`${base}/api/v1/whistles/contexts/COMMUNITY/${community.id}`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(outsiderList.status, 403);

    const complexGrapheme = "👨‍👩‍👧‍👦";
    const exactLimit = await sendWhistle(
      base,
      unicodeMember.cookie,
      community.id,
      complexGrapheme.repeat(33),
    );
    assert.equal(exactLimit.status, 201);
    const overLimit = await sendWhistle(
      base,
      unicodeMember.cookie,
      community.id,
      complexGrapheme.repeat(34),
    );
    assert.equal(overLimit.status, 400);

    const durableSecret = "secret-body-never-persisted";
    const first = await sendWhistle(base, founder.cookie, community.id, durableSecret);
    assert.equal(first.status, 201);
    const firstPayload = (await first.json()) as {
      whistle: { id: string; body: string; createdAt: string; expiresAt: string };
      remainingToday: number;
      resetsAt: string;
    };
    assert.equal(firstPayload.remainingToday, 10);
    assert.equal(firstPayload.whistle.body, durableSecret);
    assert.equal(firstPayload.whistle.expiresAt, utcMidnightAfter(firstPayload.whistle.createdAt));
    assert.equal(firstPayload.resetsAt, firstPayload.whistle.expiresAt);
    const whistleId = firstPayload.whistle.id;

    const bodyTtl = await redisCommand(["PTTL", `whistle:body:${whistleId}`]);
    assert.equal(typeof bodyTtl, "number");
    assert.ok((bodyTtl as number) > 0);
    assert.ok(
      (bodyTtl as number) <= new Date(firstPayload.resetsAt).getTime() - Date.now() + 2_000,
    );

    const list = await fetch(`${base}/api/v1/whistles/contexts/COMMUNITY/${community.id}`, {
      headers: headers(member.cookie),
    });
    assert.equal(list.status, 200);
    const listPayload = (await list.json()) as {
      items: { id: string; body: string }[];
      remainingToday: number;
      resetsAt: string;
    };
    assert.equal(listPayload.items.find((item) => item.id === whistleId)?.body, durableSecret);
    assert.equal(listPayload.resetsAt, firstPayload.resetsAt);

    const obsoleteReveal = await fetch(`${base}/api/v1/whistles/${whistleId}/reveal`, {
      method: "POST",
      headers: headers(member.cookie),
    });
    assert.equal(obsoleteReveal.status, 404);

    const metadataJson = await db.$queryRaw<{ json: string }[]>(Prisma.sql`
      SELECT to_jsonb(w)::text AS json FROM "WhistleMetadata" w WHERE w."id" = ${whistleId}
    `);
    assert.equal(metadataJson[0]?.json.includes(durableSecret), false);
    const durablePayloadCount = await db.$queryRaw<{ count: bigint }[]>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count FROM "OutboxEvent" WHERE "payload"::text LIKE ${`%${durableSecret}%`}
    `);
    assert.equal(Number(durablePayloadCount[0]?.count ?? 0n), 0);

    const packet = (cookie: string, target: string, input: object) =>
      fetch(`${base}/api/v1/whistles/${target}`, {
        method: "POST",
        headers: headers(cookie),
        body: JSON.stringify(input),
      });
    const groupRoom = `contexts/COMMUNITY/${otherRoom.id}`;
    const privateRoom = "users/whistle_member";

    const bad = await packet(founder.cookie, groupRoom, { hoomaG: "save", body: "unsent draft" });
    assert.equal(bad.status, 400);
    assert.equal((await packet(outsider.cookie, groupRoom, { hoomaG: "save" })).status, 403);
    const preset = await packet(founder.cookie, groupRoom, { hoomaG: "save" });
    assert.equal(preset.status, 201);
    const confirmed = (await preset.json()) as {
      whistle: { id: string; body: string; hoomaG: string };
      remainingToday: number;
    };
    assert.equal(confirmed.remainingToday, 9);
    assert.equal(confirmed.whistle.hoomaG, "save");
    assert.equal(confirmed.whistle.body, "⚽ What a save!");
    assert.equal(
      await redisCommand(["GET", `whistle:body:${confirmed.whistle.id}`]),
      "⚽ What a save!",
    );
    assert.equal(await redisCommand(["GET", `whistle:preset:${confirmed.whistle.id}`]), "save");
    assert.ok(Number(await redisCommand(["PTTL", `whistle:preset:${confirmed.whistle.id}`])) > 0);
    const readback = await fetch(`${base}/api/v1/whistles/${groupRoom}`, {
      headers: headers(founder.cookie),
    });
    const history = (await readback.json()) as { items: { id: string; hoomaG?: string }[] };
    assert.equal(history.items.find(({ id }) => id === confirmed.whistle.id)?.hoomaG, "save");
    const row = await db.whistleMetadata.findUniqueOrThrow({ where: { id: confirmed.whistle.id } });
    assert.equal(Object.hasOwn(row, "hoomaG"), false);
    assert.equal(Object.hasOwn(row, "body"), false);

    const privateSend = await packet(founder.cookie, privateRoom, { hoomaG: "cooked" });
    assert.equal(privateSend.status, 201);
    const privateReceipt = (await privateSend.json()) as {
      remainingToday: number;
      whistle: { id: string; body: string; hoomaG: string };
    };
    assert.equal(privateReceipt.remainingToday, 8);
    assert.equal(privateReceipt.whistle.hoomaG, "cooked");
    assert.equal(privateReceipt.whistle.body, "⚽ I'm cooked!");
    assert.equal(
      await redisCommand(["GET", `whistle:preset:${privateReceipt.whistle.id}`]),
      "cooked",
    );
    const intents = await db.outboxEvent.findMany({
      where: { payload: { path: ["whistleId"], equals: privateReceipt.whistle.id } },
    });
    assert.equal(intents.length, 1);
    assert.equal(Object.hasOwn(intents[0]!.payload as object, "hoomaG"), false);
    assert.equal(Object.hasOwn(intents[0]!.payload as object, "body"), false);

    // Bring the same account just below its existing shared boundary without exercising the independent burst limiter.
    await db.whistleQuota.update({
      where: { userId: founder.userId },
      data: { used: 10 },
    });
    const race = await Promise.all([
      packet(founder.cookie, groupRoom, { hoomaG: "respect" }),
      packet(founder.cookie, privateRoom, { body: "race" }),
    ]);
    assert.deepEqual(race.map(({ status }) => status).sort(), [201, 429]);
    assert.equal(
      (await packet(founder.cookie, privateRoom, { body: "denied private" })).status,
      429,
    );
    const someoneElse = await packet(concurrent.cookie, groupRoom, { hoomaG: "queen" });
    assert.equal(someoneElse.status, 201);
    const newGroupReceipt = (await someoneElse.json()) as {
      remainingToday: number;
      whistle: { id: string; hoomaG: string; body: string };
    };
    assert.equal(newGroupReceipt.remainingToday, 10);
    assert.equal(newGroupReceipt.whistle.hoomaG, "queen");
    assert.equal(newGroupReceipt.whistle.body, "⚽ Queen of the pitch!");
    const newGroupReadback = await fetch(`${base}/api/v1/whistles/${groupRoom}`, {
      headers: headers(founder.cookie),
    });
    const newGroupHistory = (await newGroupReadback.json()) as {
      items: { id: string; hoomaG?: string }[];
    };
    assert.equal(
      newGroupHistory.items.find(({ id }) => id === newGroupReceipt.whistle.id)?.hoomaG,
      "queen",
    );

    const remainingAttempts = await Promise.all(
      Array.from({ length: 11 }, (_, index) =>
        sendWhistle(base, concurrent.cookie, community.id, `race-${index}`),
      ),
    );
    assert.equal(remainingAttempts.filter((response) => response.status === 201).length, 10);
    assert.equal(remainingAttempts.filter((response) => response.status === 429).length, 1);

    const tooLong = await sendWhistle(base, member.cookie, community.id, "⚽".repeat(34));
    assert.equal(tooLong.status, 400);

    const expiredId = "expired-whistle-metadata";
    await db.$executeRaw(Prisma.sql`
      INSERT INTO "WhistleMetadata" ("id", "authorUserId", "contextType", "contextId", "createdAt", "expiresAt")
      VALUES (${expiredId}, ${member.userId}, CAST('COMMUNITY' AS "WhistleContextType"), ${community.id}, ${new Date(Date.now() - 86_400_000)}, ${new Date(Date.now() - 1_000)})
    `);
    const cleanupTrigger = await fetch(
      `${base}/api/v1/whistles/contexts/COMMUNITY/${community.id}`,
      { headers: headers(member.cookie) },
    );
    assert.equal(cleanupTrigger.status, 200);
    const afterExpiredInsert = (await cleanupTrigger.json()) as { items: Array<{ id: string }> };
    assert.equal(
      afterExpiredInsert.items.some((item) => item.id === expiredId),
      false,
    );
    const expiredCount = await db.whistleMetadata.count({ where: { id: expiredId } });
    assert.equal(expiredCount, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
