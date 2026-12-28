import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const db = getDatabaseClient();

test("Play referee choice works without a community: yourself is active, a named referee is pending, candidates are eligible", async (t) => {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const suffix = randomUUID().slice(0, 8);

  async function session(role: string) {
    const username = `refchoice_${role}_${suffix}`;
    const res = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { origin: config.WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        loginUsername: username,
        displayUsername: username,
        displayName: role,
        password: randomUUID(),
      }),
    });
    assert.equal(res.status, 201, await res.clone().text());
    const cookie = res.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    return { username, cookie, userId };
  }

  const organizer = await session("organizer");
  const teammate = await session("teammate");
  const coach = await session("coach");
  const recent = await session("recent");
  const disabled = await session("disabled");
  const assistant = await session("assistant");

  // The organiser's team: the organiser and the teammate play; the coach holds the COACH responsibility.
  const team = await db.team.create({
    data: {
      slug: `ref-choice-${suffix}`,
      name: "Referee Choice",
      createdByUserId: organizer.userId,
      players: {
        create: [
          { userId: organizer.userId },
          { userId: teammate.userId },
          { userId: disabled.userId },
        ],
      },
      responsibilities: {
        create: [
          { userId: coach.userId, role: "COACH" },
          { userId: assistant.userId, role: "ASSISTANT" },
        ],
      },
    },
  });
  const sanction = await db.userSanction.create({
    data: {
      actorUserId: organizer.userId,
      targetUserId: disabled.userId,
      actionType: "ACCOUNT_DISABLED",
      reason: "Integration test",
    },
  });
  t.after(async () => {
    await db.userSanction.delete({ where: { id: sanction.id } });
    await db.team.delete({ where: { id: team.id } });
  });

  // A past Play game the organiser hosted, where `recent` played. It is outside any community.
  const pastGame = await db.event.create({
    data: {
      type: "PLAY",
      address: "1 Test Street, Tunis",
      status: "COMPLETED",
      title: `Past game ${suffix}`,
      startsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      timezone: "UTC",
      createdByUserId: organizer.userId,
      rsvps: {
        create: [
          { userId: organizer.userId, status: "CONFIRMED" },
          { userId: recent.userId, status: "ATTENDED" },
        ],
      },
    },
  });
  // Remove every row this test creates, including the Referee Board rows that reference the Play games.
  const createdGameIds: string[] = [pastGame.id];
  t.after(async () => {
    const games = await db.event.findMany({
      where: { id: { in: createdGameIds } },
      select: { id: true },
    });
    const ids = games.map((game) => game.id);
    await db.officiatingMatch.deleteMany({ where: { playEventId: { in: ids } } });
    await db.eventRsvp.deleteMany({ where: { eventId: { in: ids } } });
    await db.event.deleteMany({ where: { id: { in: ids } } });
  });

  const candidates = await fetch(`${origin}/api/v1/play/referee-candidates`, {
    headers: { origin: config.WEB_ORIGIN, cookie: organizer.cookie },
  });
  assert.equal(candidates.status, 200, await candidates.clone().text());
  assert.equal(candidates.headers.get("cache-control"), "private, no-store");
  const items = (await candidates.json()).items as Array<{
    username: string;
    roles: string[];
  }>;
  const byUsername = new Map(items.map((item) => [item.username, item.roles]));
  assert.deepEqual(byUsername.get(teammate.username), ["PLAYER"]);
  assert.deepEqual(byUsername.get(coach.username), ["COACH"]);
  // Every team person is offered once; an assistant simply has no role label.
  assert.deepEqual(byUsername.get(assistant.username), []);
  assert.deepEqual(byUsername.get(recent.username), ["PLAYER"]);
  assert.equal(byUsername.has(organizer.username), false, "the organiser is never a candidate");
  assert.equal(byUsername.has(disabled.username), false, "a disabled account is never offered");
  const anonymous = await fetch(`${origin}/api/v1/play/referee-candidates`, {
    headers: { origin: config.WEB_ORIGIN },
  });
  assert.equal(anonymous.status, 401);

  const startsAt = new Date(Date.now() + 3_600_000).toISOString();
  const create = (title: string, play: Record<string, unknown>) =>
    fetch(`${origin}/api/v1/events`, {
      method: "POST",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: organizer.cookie,
      },
      body: JSON.stringify({
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title,
        startsAt,
        timezone: "UTC",
        play: {
          pitchType: "FIVE_A_SIDE",
          format: "FIVE_V_FIVE",
          visibility: "PRIVATE",
          ...play,
        },
      }),
    });
  const latestAssignment = async (officialUserId: string, title: string) => {
    const event = await db.event.findFirstOrThrow({ where: { title } });
    return db.officiatingAssignment.findFirst({
      where: {
        officialUserId,
        appointedByUserId: organizer.userId,
        officiatingMatch: { playEventId: event.id },
      },
      orderBy: { createdAt: "desc" },
      select: { status: true },
    });
  };

  // Yourself: the organiser officiates at once, with no invitation.
  const selfTitle = `Self referee ${suffix}`;
  const self = await create(selfTitle, { refereeSelf: true });
  assert.equal(self.status, 201, await self.clone().text());
  const selfGame = await db.event.findFirstOrThrow({ where: { title: selfTitle } });
  createdGameIds.push(selfGame.id);
  assert.equal(selfGame.communityId, null, "no community is attached automatically");
  assert.deepEqual(await latestAssignment(organizer.userId, selfTitle), { status: "ACTIVE" });

  // A chosen teammate: pending until they accept.
  const namedTitle = `Named referee ${suffix}`;
  const named = await create(namedTitle, { refereeUsername: teammate.username });
  assert.equal(named.status, 201, await named.clone().text());
  createdGameIds.push((await db.event.findFirstOrThrow({ where: { title: namedTitle } })).id);
  assert.deepEqual(await latestAssignment(teammate.userId, namedTitle), { status: "PENDING" });

  // A handle is typed with or without @ and in any case; it is the same account.
  const atTitle = `At handle referee ${suffix}`;
  const at = await create(atTitle, { refereeUsername: `@${coach.username.toUpperCase()}` });
  assert.equal(at.status, 201, await at.clone().text());
  createdGameIds.push((await db.event.findFirstOrThrow({ where: { title: atTitle } })).id);
  assert.deepEqual(await latestAssignment(coach.userId, atTitle), { status: "PENDING" });

  // A valid handle that no account has still publishes; the invite flow has its own test.
  const unknownTitle = `Unknown referee ${suffix}`;
  const unknown = await create(unknownTitle, { refereeUsername: `nobody_${suffix}` });
  assert.equal(unknown.status, 201, await unknown.clone().text());
  createdGameIds.push((await db.event.findFirstOrThrow({ where: { title: unknownTitle } })).id);

  // Both at once is refused before anything is written.
  const bothTitle = `Both referees ${suffix}`;
  const both = await create(bothTitle, {
    refereeSelf: true,
    refereeUsername: teammate.username,
  });
  assert.equal(both.status, 400, await both.clone().text());
  assert.equal(await db.event.count({ where: { title: bothTitle } }), 0);

  // Eligibility is checked again on the server: a disabled account is refused even when typed by hand.
  const disabledTitle = `Disabled referee ${suffix}`;
  const refused = await create(disabledTitle, { refereeUsername: disabled.username });
  assert.equal(refused.status, 422, "a disabled account must not be appointed");
  assert.equal((await refused.json()).error.code, "OFFICIATING_OFFICIAL_NOT_ELIGIBLE");
  assert.equal(await db.event.count({ where: { title: disabledTitle } }), 0);
});

test("referee candidates keep recent Play players when the organiser's team is large", async (t) => {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const suffix = randomUUID().slice(0, 8);

  const registered = await fetch(`${origin}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { origin: config.WEB_ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({
      loginUsername: `cap_org_${suffix}`,
      displayUsername: `cap_org_${suffix}`,
      displayName: "Cap organiser",
      password: randomUUID(),
    }),
  });
  assert.equal(registered.status, 201, await registered.clone().text());
  const cookie = registered.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const { userId: organizerId } = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: `cap_org_${suffix}` },
  });
  const organizer = { id: organizerId };
  const teamPlayers = await Promise.all(
    Array.from({ length: 55 }, (_, index) =>
      db.user.create({
        data: {
          presentation: {
            create: { username: `cap_team_${index}_${suffix}`, displayName: `Team ${index}` },
          },
        },
      }),
    ),
  );
  const recent = await db.user.create({
    data: {
      presentation: { create: { username: `cap_recent_${suffix}`, displayName: "Recent player" } },
    },
  });
  const team = await db.team.create({
    data: {
      slug: `cap-team-${suffix}`,
      name: "Cap team",
      createdByUserId: organizer.id,
      players: {
        create: [{ userId: organizer.id }, ...teamPlayers.map((user) => ({ userId: user.id }))],
      },
    },
  });
  const game = await db.event.create({
    data: {
      type: "PLAY",
      address: "1 Test Street, Tunis",
      status: "COMPLETED",
      title: `Cap past game ${suffix}`,
      startsAt: new Date(Date.now() - 2 * 86400e3),
      timezone: "UTC",
      createdByUserId: organizer.id,
      rsvps: {
        create: [
          { userId: organizer.id, status: "CONFIRMED" },
          { userId: recent.id, status: "ATTENDED" },
        ],
      },
    },
  });
  t.after(async () => {
    await db.officiatingMatch.deleteMany({ where: { playEventId: game.id } });
    await db.eventRsvp.deleteMany({ where: { eventId: game.id } });
    await db.event.delete({ where: { id: game.id } });
    await db.team.delete({ where: { id: team.id } });
    await db.user.deleteMany({
      where: { id: { in: [organizer.id, recent.id, ...teamPlayers.map((user) => user.id)] } },
    });
  });

  const res = await fetch(`${origin}/api/v1/play/referee-candidates`, {
    headers: { origin: config.WEB_ORIGIN, cookie },
  });
  assert.equal(res.status, 200, await res.clone().text());
  const usernames = ((await res.json()).items as Array<{ username: string }>).map(
    (item) => item.username,
  );
  assert.ok(
    usernames.includes(`cap_recent_${suffix}`),
    "recent Play player must survive a large team",
  );
  assert.ok(usernames.length <= 100);
});
