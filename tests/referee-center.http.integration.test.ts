import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { officiatingStateSchema, refereeCenterPageSchema } from "@hooma/contracts/officiating";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { refereeFixtureHref } from "../packages/frontend/src/officiating/referee-center-path.js";
import { refereeCenterFixtures } from "./helpers/referee-center-fixtures.js";

const db = getDatabaseClient();

test("Referee Center scopes, filters and paginates one canonical fixture per Board across destinations", async (t) => {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  async function register(role: string, alreadyReferee = true) {
    const username = `center_${role}_${randomUUID().slice(0, 8)}`;
    const response = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { origin: config.WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        loginUsername: username,
        displayUsername: username,
        displayName: role,
        password: randomUUID(),
      }),
    });
    assert.equal(response.status, 201, await response.clone().text());
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    userIds.push(userId);
    if (alreadyReferee)
      await db.user.update({ where: { id: userId }, data: { identities: ["REFEREE"] } });
    return { userId, cookie };
  }
  const [referee, organizer, outsider] = await Promise.all([
    register("referee"),
    register("owner"),
    register("other"),
  ]);
  const when = new Date("2026-12-17T20:00:00.000Z");
  const f = await refereeCenterFixtures(db, referee.userId, organizer.userId, when);
  t.after(async () => {
    await f.cleanup();
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  });

  const get = (path: string, user?: { cookie: string }) =>
    fetch(origin + path, {
      headers: { origin: config.WEB_ORIGIN, ...(user ? { cookie: user.cookie } : {}) },
    });
  const centerPath = "/api/v1/officiating/center";
  async function center(user: { cookie: string }, query = "") {
    const response = await get(`${centerPath}?${query}`, user);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return refereeCenterPageSchema.parse(await response.json());
  }

  assert.equal((await get(centerPath)).status, 401);
  assert.equal((await get(`${centerPath}?cursor=bogus`, referee)).status, 400);
  assert.equal((await get(`${centerPath}?destination=calendar`, referee)).status, 400);
  assert.deepEqual((await center(outsider)).items, []);
  assert.deepEqual((await center(outsider, "destination=record")).record, {
    competitionReports: 0,
    privateReports: 0,
  });
  assert.ok(
    (await center(organizer)).items.some(
      (item) => item.context.type === "PRIVATE" && item.context.fixtureId === f.neverVisible.id,
    ),
  );
  const ordinary = await register("ordinary", false);
  const activate = (headers: Record<string, string>) =>
    fetch(`${origin}/api/v1/me/profile/identities/referee`, { method: "POST", headers });
  assert.equal((await center(ordinary)).canCreatePrivate, false);
  assert.equal((await activate({ origin: config.WEB_ORIGIN })).status, 401);
  assert.equal(
    (await activate({ cookie: ordinary.cookie, origin: "https://outside.example" })).status,
    403,
  );
  assert.equal((await center(ordinary)).canCreatePrivate, false);
  const activated = await activate({ cookie: ordinary.cookie, origin: config.WEB_ORIGIN });
  assert.equal(activated.status, 200, await activated.clone().text());
  assert.deepEqual((await activated.json()).identities, ["REFEREE"]);
  assert.equal((await center(ordinary)).canCreatePrivate, true);

  const desk = await center(referee);
  assert.ok(desk.canCreatePrivate);
  assert.deepEqual(
    desk.items.slice(0, 3).map((item) => item.lifecycle),
    ["LIVE", "AWAITING_REPORT", "INVITED"],
  );
  assert.ok(
    desk.items.some(
      (item) => item.context.type === "PRIVATE" && item.context.fixtureId === f.owned.id,
    ),
  );
  assert.ok(desk.items.every((item) => item.lifecycle !== "COMPLETED"));
  assert.equal(
    desk.items.find((item) => item.context.type === "TOURNAMENT")?.venueLabel,
    "Center QA pitch address",
  );

  const cal = await center(
    referee,
    `destination=calendar&from=${encodeURIComponent("2026-12-01T00:00:00.000Z")}&until=${encodeURIComponent("2027-01-01T00:00:00.000Z")}`,
  );
  assert.equal(cal.items.length, 6);
  assert.deepEqual(
    new Set(cal.items.map((item) => item.context.type)),
    new Set(["PLAY", "TEAM_GAME", "TOURNAMENT", "PRIVATE"]),
  );
  assert.ok(
    cal.items.every(
      (item) => item.scheduledAt === when.toISOString() && item.lifecycle !== "INVITED",
    ),
  );
  const atKickoff = await center(
    referee,
    `destination=calendar&from=${encodeURIComponent(when.toISOString())}&until=${encodeURIComponent(new Date(when.getTime() + 1).toISOString())}`,
  );
  assert.deepEqual(
    atKickoff.items.map((item) => item.id),
    cal.items.map((item) => item.id),
  );

  const invitationFilter = await center(referee, "destination=my-games&lifecycle=INVITED");
  assert.deepEqual(
    invitationFilter.items.map((item) => item.id),
    [f.invitation.officiatingMatch?.id],
  );
  const liveFilter = await center(referee, "destination=my-games&lifecycle=LIVE");
  assert.deepEqual(
    liveFilter.items.map((item) => item.id),
    [f.game.officiatingMatch?.id],
  );
  const reviewFilter = await center(referee, "destination=my-games&lifecycle=AWAITING_REPORT");
  assert.deepEqual(
    reviewFilter.items.map((item) => item.id),
    [f.awaiting.officiating?.id],
  );

  const accumulated: typeof desk.items = [];
  let cursor: string | null = null;
  do {
    const page = await center(
      referee,
      `destination=my-games&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
    );
    assert.ok(page.items.length <= 2);
    assert.ok(page.nextCursor === null || page.nextCursor !== cursor);
    accumulated.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(accumulated.length, 8);
  assert.deepEqual(
    accumulated.map((item) => item.id),
    (await center(referee, "destination=my-games")).items.map((item) => item.id),
  );
  assert.equal(new Set(accumulated.map((item) => item.id)).size, accumulated.length);
  assert.ok(!accumulated.some((item) => item.title === "Revoked confidential fixture"));
  assert.ok(
    !accumulated.some(
      (item) => item.context.type === "PRIVATE" && item.context.fixtureId === f.neverVisible.id,
    ),
  );

  const record = await center(referee, "destination=record&limit=1");
  assert.equal(record.items.length, 1);
  assert.ok(record.nextCursor);
  assert.deepEqual(record.record, { competitionReports: 1, privateReports: 1 });
  const recordNext = await center(
    referee,
    `destination=record&limit=1&cursor=${record.nextCursor}`,
  );
  assert.equal(recordNext.items.length, 1);
  assert.equal(recordNext.nextCursor, null);
  assert.deepEqual(
    new Set([...record.items, ...recordNext.items].map((item) => item.context.type)),
    new Set(["TOURNAMENT", "PRIVATE"]),
  );

  // Resolve the same fixture's Board through its owning HTTP endpoint, not a Center-specific clone.
  for (const row of [
    desk.items.find((item) => item.context.type === "TEAM_GAME"),
    desk.items.find((item) => item.context.type === "PLAY"),
    cal.items.find((item) => item.context.type === "TOURNAMENT"),
    accumulated.find((item) => item.context.type === "PRIVATE"),
  ]) {
    const context = row!.context;
    const target = refereeFixtureHref(context);
    const endpoint =
      context.type === "PRIVATE"
        ? `/api/v1/officiating/private/${context.fixtureId}/referee`
        : context.type === "TOURNAMENT"
          ? `/api/v1${target}/referee`
          : `/api/v1${target}`;
    const board = await get(endpoint, referee);
    assert.equal(board.status, 200, await board.clone().text());
    const state = officiatingStateSchema.parse(await board.json());
    if (context.type === "TOURNAMENT") assert.equal(state.tournamentMatchId, context.matchId);
    if (context.type === "PLAY") assert.equal(state.playEventId, context.eventId);
    if (context.type === "TEAM_GAME") assert.equal(state.teamGameId, context.gameId);
    if (context.type === "PRIVATE") assert.equal(state.privateFixtureId, context.fixtureId);
  }
});
