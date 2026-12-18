import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

test("Hire scopes private requests and hands existing games to their canonical appointment", async () => {
  const db = getDatabaseClient();
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL!,
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const ids: string[] = [];
  const base = "/api/v1/officiating";
  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        ...(cookie && { cookie }),
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  async function register() {
    const username = `hire_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const result = await call("POST", "/api/public/v1/auth/register", undefined, {
      loginUsername: username,
      displayUsername: username,
      displayName: "Hire journey test",
      password: randomUUID(),
    });
    assert.equal(result.status, 201);
    const cookie = result.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const credential = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    ids.push(credential.userId);
    return { username, id: credential.userId, cookie };
  }
  async function list(cookie: string) {
    const response = await call("GET", `${base}/hire`, cookie);
    assert.equal(response.status, 200);
    return (await response.json()).items;
  }
  let fixtureId: string | undefined;
  const eventIds: string[] = [];
  try {
    const requester = await register();
    const referee = await register();
    const stranger = await register();
    const input = {
      username: referee.username,
      commandKey: randomUUID(),
      note: "Private five-a-side",
    };
    await db.user.update({ where: { id: referee.id }, data: { identities: ["REFEREE"] } });
    assert.equal(
      (await call("POST", `${base}/hire`, requester.cookie, input)).status,
      409,
      "not opted in",
    );
    const unlistedProfile = await call("GET", `/api/public/v1/profiles/${referee.username}`);
    assert.equal((await unlistedProfile.json()).refereeHireAvailable, undefined);
    await db.userPresentation.update({
      where: { userId: referee.id },
      data: { refereeDirectoryOptIn: true },
    });
    const profile = await call("GET", `/api/public/v1/profiles/${referee.username}`);
    assert.equal((await profile.json()).refereeHireAvailable, true);
    for (const actor of [requester, stranger]) {
      const event = await db.event.create({
        data: {
          type: "PLAY",
          title: "Upcoming Hire test game",
          createdByUserId: actor.id,
          startsAt: new Date(Date.now() + 3600_000),
          timezone: "UTC",
          playDetails: { create: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE" } },
        },
        select: { id: true },
      });
      eventIds.push(event.id);
    }
    const eligible = await call("GET", `${base}/hire/eligible-fixtures`, requester.cookie);
    assert.equal(eligible.status, 200);
    assert.deepEqual(
      (await eligible.json()).items.map((item: { context: unknown }) => item.context),
      [{ type: "PLAY", eventId: eventIds[0] }],
    );
    const playBoard = `/api/v1/events/${eventIds[0]}/referee`;
    const initial = await (await call("GET", playBoard, requester.cookie)).json();
    const activated = await call("PUT", `${playBoard}/activation`, requester.cookie, {
      enabled: true,
      expectedRevision: initial.revision,
    });
    assert.equal(activated.status, 200);
    const invite = await call("POST", `${playBoard}/appointment`, requester.cookie, {
      mode: "DIRECTORY",
      username: referee.username,
      expectedRevision: (await activated.json()).revision,
    });
    assert.equal(invite.status, 200);
    assert.equal((await invite.json()).assignment.status, "PENDING");
    const officialView = await (await call("GET", playBoard, referee.cookie)).json();
    assert.equal(officialView.viewer.canControl, false);
    const response = await call("POST", `${playBoard}/appointment/response`, referee.cookie, {
      decision: "ACCEPT",
      expectedRevision: officialView.revision,
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).assignment.status, "ACTIVE");
    assert.deepEqual(
      await list(referee.cookie),
      [],
      "regular appointments never create private Hire rows",
    );
    const pending = await call("POST", `${base}/hire`, requester.cookie, input);
    assert.equal(pending.status, 201);
    const created = await pending.json();
    assert.equal(created.status, "PENDING");
    assert.equal((await list(referee.cookie))[0].direction, "RECEIVED");
    assert.equal((await list(requester.cookie))[0].direction, "SENT");
    assert.deepEqual(await list(stranger.cookie), []);
    assert.equal(
      (await (await call("POST", `${base}/hire`, requester.cookie, input)).json()).id,
      created.id,
    );
    assert.equal(
      (await call("POST", `${base}/hire`, requester.cookie, { ...input, commandKey: randomUUID() }))
        .status,
      409,
      "a second key cannot open a duplicate appointment request",
    );
    const decisionPath = `${base}/hire/${created.id}/decision`;
    assert.equal(
      (await call("POST", decisionPath, stranger.cookie, { decision: "ACCEPT" })).status,
      404,
    );
    assert.equal(
      (await call("POST", decisionPath, requester.cookie, { decision: "ACCEPT" })).status,
      403,
    );
    const fixture = {
      hireRequestId: created.id,
      homeName: "Home",
      awayName: "Away",
      rosterMode: "TEAM_ONLY",
      consentAttested: true,
      home: [],
      away: [],
    };
    assert.equal((await call("POST", `${base}/private`, referee.cookie, fixture)).status, 409);
    assert.equal(
      (await call("POST", decisionPath, referee.cookie, { decision: "ACCEPT" })).status,
      200,
    );
    assert.equal(
      await db.officiatingPrivateFixture.count({ where: { ownerUserId: referee.id } }),
      0,
    );
    assert.equal((await list(referee.cookie))[0].canCreateFixture, true);
    assert.equal((await list(requester.cookie))[0].canCreateFixture, false);
    assert.equal((await call("POST", `${base}/private`, requester.cookie, fixture)).status, 403);
    const [submitted, repeated] = await Promise.all([
      call("POST", `${base}/private`, referee.cookie, fixture),
      call("POST", `${base}/private`, referee.cookie, fixture),
    ]);
    assert.equal(submitted.status, 201);
    fixtureId = (await submitted.json()).id;
    assert.ok(fixtureId);
    assert.equal(repeated.status, 201);
    assert.equal((await repeated.json()).id, fixtureId);
    assert.equal(
      await db.officiatingPrivateFixture.count({ where: { ownerUserId: referee.id } }),
      1,
    );
    assert.equal((await list(referee.cookie))[0].fixtureId, fixtureId);
    assert.equal((await list(requester.cookie))[0].fixtureId, null);
    for (const [decision, actor, expected] of [
      ["DECLINE", referee, "DECLINED"],
      ["WITHDRAW", requester, "WITHDRAWN"],
    ] as const) {
      const request = await call("POST", `${base}/hire`, requester.cookie, {
        ...input,
        commandKey: randomUUID(),
      });
      const { id } = await request.json();
      const resolved = await call("POST", `${base}/hire/${id}/decision`, actor.cookie, {
        decision,
      });
      assert.equal(resolved.status, 200);
      assert.equal((await resolved.json()).status, expected);
      assert.equal(
        (await call("POST", `${base}/private`, referee.cookie, { ...fixture, hireRequestId: id }))
          .status,
        409,
      );
    }
  } finally {
    if (fixtureId) {
      await db.officiatingMatch.deleteMany({ where: { privateFixtureId: fixtureId } });
      await db.officiatingPrivateFixture.deleteMany({ where: { id: fixtureId } });
    }
    await db.officiatingMatch.deleteMany({ where: { playEventId: { in: eventIds } } });
    await db.event.deleteMany({ where: { id: { in: eventIds } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
