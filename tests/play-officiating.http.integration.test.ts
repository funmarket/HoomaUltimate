import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { officiatingStateSchema } from "@hooma/contracts/officiating";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { expireRefereeBoards } from "../apps/api/src/bootstrap/referee-expiration.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const db = getDatabaseClient();
test("Play creates, appoints and replaces referees under Event owner lock without an official result writer", async (t) => {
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
    const username = `play_${role}_${suffix}`;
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
  const organizer = await session("owner"),
    coach = await session("coach"),
    manager = await session("manager"),
    player = await session("player"),
    general = await session("general"),
    disabled = await session("disabled"),
    outsider = await session("outsider");
  const community = await db.community.create({
    data: { slug: `play-board-${suffix}`, name: "Play Board", createdByUserId: manager.userId },
  });
  await db.communityMembership.createMany({
    data: [
      { communityId: community.id, userId: manager.userId, role: "FOUNDER" },
      { communityId: community.id, userId: coach.userId, role: "COACH" },
      { communityId: community.id, userId: organizer.userId, role: "COACH" },
    ],
  });
  const team = await db.team.create({
    data: {
      slug: `related-team-${suffix}`,
      name: "Referee picker Team",
      createdByUserId: manager.userId,
      communityId: community.id,
    },
  });
  t.after(async () => {
    await db.team.delete({ where: { id: team.id } });
  });
  await db.teamPlayer.createMany({
    data: [
      { teamId: team.id, userId: player.userId, positions: [] },
      { teamId: team.id, userId: organizer.userId, positions: [] },
      { teamId: team.id, userId: general.userId, positions: [], active: false },
    ],
  });
  await db.teamResponsibilityAssignment.create({
    data: { teamId: team.id, userId: coach.userId, role: "COACH" },
  });
  const teammates = (account?: { cookie: string }) =>
    fetch(`${origin}/api/v1/teams/referee-teammates`, {
      headers: account ? { cookie: account.cookie } : {},
    });
  assert.equal((await teammates()).status, 401);
  const ownTeam = await teammates(organizer);
  assert.equal(ownTeam.status, 200, await ownTeam.clone().text());
  assert.equal(ownTeam.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await ownTeam.json(), {
    items: [
      { username: coach.username, displayName: "coach" },
      { username: player.username, displayName: "player" },
    ],
    nextCursor: null,
  });
  const unrelated = await teammates(outsider);
  assert.equal(unrelated.status, 200);
  assert.deepEqual(await unrelated.json(), { items: [], nextCursor: null });
  const startsAt = new Date().toISOString();
  const create = (user: { cookie: string }, title: string, username?: string) =>
    fetch(`${origin}/api/v1/events`, {
      method: "POST",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: user.cookie,
      },
      body: JSON.stringify({
        communityId: community.id,
        type: "PLAY",
        title,
        startsAt,
        timezone: "UTC",
        play: {
          pitchType: "FIVE_A_SIDE",
          format: "FIVE_V_FIVE",
          visibility: "PRIVATE",
          ...(username && { refereeUsername: username }),
        },
      }),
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
  });
  const search = (
    query: string,
    user?: { cookie: string },
    scope: Record<string, string> = { communityId: community.id },
  ) =>
    fetch(
      `${origin}/api/v1/events/referee/candidates?${new URLSearchParams({ query, ...scope })}`,
      { headers: { origin: config.WEB_ORIGIN, ...(user && { cookie: user.cookie }) } },
    );
  assert.equal((await search("general")).status, 401);
  assert.equal((await search("general", outsider)).status, 403);
  assert.equal((await search("g", organizer)).status, 400);
  const byName = await search("Gener", organizer);
  assert.equal(byName.status, 200, await byName.clone().text());
  assert.equal(byName.headers.get("cache-control"), "private, no-store");
  const candidates = (await byName.json()).items as Array<Record<string, unknown>>;
  assert.deepEqual(
    candidates.find((row) => row.username === general.username),
    {
      username: general.username,
      displayName: "general",
    },
  );
  const byHandle = await search(`@${general.username.toUpperCase()}`, organizer);
  assert.equal(byHandle.status, 200, await byHandle.clone().text());
  assert.deepEqual(await byHandle.json(), {
    items: [{ username: general.username, displayName: "general" }],
  });
  const disabledSearch = await search(disabled.username, organizer);
  assert.equal(disabledSearch.status, 200);
  assert.deepEqual(await disabledSearch.json(), { items: [] });
  assert.equal((await search(general.username, organizer, {})).status, 400);
  assert.equal(
    (await search(general.username, outsider, { pitchBookingId: "unavailable" })).status,
    409,
  );

  const createStandalone = (refereeUsername: string, visibility: "OPEN" | "PRIVATE") =>
    fetch(`${origin}/api/v1/events`, {
      method: "POST",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: outsider.cookie,
      },
      body: JSON.stringify({
        type: "PLAY",
        title: `Standalone ${visibility} appointment`,
        startsAt,
        timezone: "UTC",
        venueName: "Community-free pitch",
        address: "21 Test Street",
        play: {
          pitchSurface: "SYNTHETIC_TURF",
          format: "FIVE_V_FIVE",
          visibility,
          refereeUsername,
        },
      }),
    });
  const standalone = await createStandalone(general.username, "PRIVATE");
  assert.equal(standalone.status, 201, await standalone.clone().text());
  const standaloneId = (await standalone.json()).id as string;
  t.after(async () => {
    await db.officiatingMatch.deleteMany({ where: { playEventId: standaloneId } });
    await db.event.deleteMany({ where: { id: standaloneId } });
  });
  const standaloneRow = await db.event.findUniqueOrThrow({ where: { id: standaloneId } });
  assert.equal(standaloneRow.communityId, null);
  const standaloneBoard = await fetch(`${origin}/api/v1/events/${standaloneId}/referee`, {
    headers: { origin: config.WEB_ORIGIN, cookie: general.cookie },
  });
  assert.equal(standaloneBoard.status, 200, await standaloneBoard.clone().text());
  const pending = officiatingStateSchema.parse(await standaloneBoard.json());
  assert.equal(pending.assignment?.status, "PENDING");
  assert.equal(pending.assignment?.officialUserId, general.userId);
  assert.equal(pending.viewer.canControl, false);

  const self = await createStandalone(`@${outsider.username}`, "OPEN");
  assert.equal(self.status, 201, await self.clone().text());
  const selfId = (await self.json()).id as string;
  t.after(async () => {
    await db.officiatingMatch.deleteMany({ where: { playEventId: selfId } });
    await db.event.deleteMany({ where: { id: selfId } });
  });
  const selfBoard = await fetch(`${origin}/api/v1/events/${selfId}/referee`, {
    headers: { origin: config.WEB_ORIGIN, cookie: outsider.cookie },
  });
  assert.equal(selfBoard.status, 200, await selfBoard.clone().text());
  const active = officiatingStateSchema.parse(await selfBoard.json());
  assert.equal(active.assignment?.officialUserId, outsider.userId);
  assert.equal(active.assignment?.status, "ACTIVE");
  assert.equal(active.viewer.canControl, true);

  const detail = (id: string, user: { cookie: string }) =>
    fetch(`${origin}/api/v1/play/matches/${id}`, {
      headers: { origin: config.WEB_ORIGIN, cookie: user.cookie },
    });
  const ownDetail = await detail(selfId, outsider);
  assert.equal(ownDetail.status, 200);
  assert.equal((await ownDetail.json()).viewerHasRefereeAssignment, true);
  const otherDetail = await detail(selfId, player);
  assert.equal(otherDetail.status, 200);
  assert.equal((await otherDetail.json()).viewerHasRefereeAssignment, false);
  assert.equal((await detail(standaloneId, player)).status, 404);

  assert.equal((await create(outsider, "Unauthorized game", general.username)).status, 403);
  assert.equal((await create(organizer, "Disabled appointee", disabled.username)).status, 422);
  assert.equal((await create(organizer, "Unavailable appointee", `missing_${suffix}`)).status, 422);
  assert.equal(await db.event.count({ where: { communityId: community.id } }), 0);

  const unassigned = await create(organizer, "No referee");
  assert.equal(unassigned.status, 201, await unassigned.clone().text());
  const unassignedId = (await unassigned.json()).id as string;
  assert.equal(await db.officiatingMatch.count({ where: { playEventId: unassignedId } }), 0);

  const created = await create(organizer, "Play Board", `@${general.username}`);
  assert.equal(created.status, 201, await created.clone().text());
  const eventId = (await created.json()).id as string;
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  t.after(async () => {
    await db.officiatingMatch.deleteMany({
      where: { playEventId: { in: [eventId, unassignedId] } },
    });
    await db.event.deleteMany({ where: { id: { in: [eventId, unassignedId] } } });
    await db.community.delete({ where: { id: community.id } });
  });
  await db.eventRsvp.createMany({
    data: [organizer, player].map(({ userId }) => ({ eventId, userId, status: "CONFIRMED" })),
  });
  await db.formation.create({
    data: {
      eventId: event.id,
      createdByUserId: organizer.userId,
      name: "Play sides",
      format: "FIVE_V_FIVE",
      published: true,
      slots: {
        create: [
          { userId: organizer.userId, team: "A", position: "GK", label: "A", x: 0, y: 0 },
          { userId: player.userId, team: "B", position: "GK", label: "B", x: 0, y: 0 },
        ],
      },
    },
  });
  const searchExisting = (user: { cookie: string }) =>
    fetch(
      `${origin}/api/v1/events/referee/candidates?${new URLSearchParams({ query: general.username, eventId: event.id })}`,
      { headers: { origin: config.WEB_ORIGIN, cookie: user.cookie } },
    );
  const managerSearch = await searchExisting(coach);
  assert.equal(managerSearch.status, 200, await managerSearch.clone().text());
  assert.deepEqual(await managerSearch.json(), {
    items: [{ username: general.username, displayName: "general" }],
  });
  assert.equal((await searchExisting(general)).status, 403);
  const path = `/api/v1/events/${event.id}/referee`;
  const request = (user: { cookie: string }, suffix = "", body?: object, method = "POST") =>
    fetch(origin + path + suffix, {
      method: body ? method : "GET",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: user.cookie,
      },
      ...(body && { body: JSON.stringify(body) }),
    });
  async function state(user: { cookie: string }, suffix = "", body?: object, method = "POST") {
    const result = await request(user, suffix, body, method);
    assert.equal(result.status, 200, await result.clone().text());
    return officiatingStateSchema.parse(await result.json());
  }
  let board = await state(general);
  assert.equal(board.assignment?.status, "PENDING");
  assert.equal(board.viewer.canControl, false);
  assert.equal(board.assignment?.officialUserId, general.userId);
  const assignments = await fetch(`${origin}/api/v1/events/referee/assignments`, {
    headers: { origin: config.WEB_ORIGIN, cookie: general.cookie },
  });
  assert.equal(assignments.status, 200, await assignments.clone().text());
  assert.ok(
    (await assignments.json()).items.some(
      (item: { context: { eventId?: string } }) => item.context.eventId === event.id,
    ),
  );
  board = await state(general, "/appointment/response", {
    decision: "ACCEPT",
    expectedRevision: board.revision,
  });
  assert.equal((await state(general)).assignment?.status, "ACTIVE");
  assert.equal((await state(general)).viewer.canControl, true);
  board = await state(organizer);
  for (const [candidate, role] of [
    [coach, "COACH"],
    [manager, "MANAGER"],
    [player, "PLAYER"],
  ] as const) {
    assert.ok(
      board.appointmentCandidates?.some(
        (row) => row.username === candidate.username && row.roles.includes(role),
      ),
    );
    board = await state(organizer, "/appointment", {
      mode: "USERNAME",
      username: candidate.username,
      expectedRevision: board.revision,
    });
    assert.equal(board.assignment?.officialUserId, candidate.userId);
  }
  board = await state(coach, "/appointment", {
    mode: "USERNAME",
    username: general.username,
    expectedRevision: board.revision,
  });
  board = await state(general, "/appointment/response", {
    decision: "ACCEPT",
    expectedRevision: board.revision,
  });
  board = await state(manager, "/appointment", {
    mode: "USERNAME",
    username: player.username,
    expectedRevision: board.revision,
  });
  assert.ok(
    [403, 404].includes(
      (await request(general, "/period", { command: "KICKOFF", expectedRevision: board.revision }))
        .status,
    ),
  );
  const before = await db.officiatingMatch.findUniqueOrThrow({
    where: { playEventId: event.id },
    include: { assignments: true },
  });
  assert.ok(
    [403, 404].includes(
      (
        await request(outsider, "/appointment", {
          mode: "USERNAME",
          username: general.username,
          expectedRevision: board.revision,
        })
      ).status,
    ),
  );
  const refused = await request(organizer, "/appointment", {
    mode: "USERNAME",
    username: disabled.username,
    expectedRevision: board.revision,
  });
  assert.equal(refused.status, 422, await refused.text());
  assert.equal(
    (
      await request(disabled, "/appointment", {
        mode: "USERNAME",
        username: general.username,
        expectedRevision: board.revision,
      })
    ).status,
    403,
  );

  assert.deepEqual(
    await db.officiatingMatch.findUniqueOrThrow({
      where: { playEventId: event.id },
      include: { assignments: true },
    }),
    before,
  );
  board = await state(player, "/appointment/response", {
    decision: "ACCEPT",
    expectedRevision: board.revision,
  });
  const readyRoster = board.preparation?.roster;
  assert.equal(readyRoster?.HOME.length, 1);
  assert.equal(readyRoster?.AWAY.length, 1);
  board = await state(player, "/period", preparationCommand(board.revision));
  assert.equal(board.preparation?.toss?.firstKickoff, "HOME");
  assert.equal(board.phase, "READY");
  const [kickoff, replace] = await Promise.all([
    request(player, "/period", { command: "KICKOFF", expectedRevision: board.revision }),
    request(organizer, "/appointment", {
      mode: "USERNAME",
      username: general.username,
      expectedRevision: board.revision,
    }),
  ]);
  assert.equal([kickoff.status, replace.status].filter((status) => status === 200).length, 1);
  assert.ok([403, 404, 409].includes(kickoff.status === 200 ? replace.status : kickoff.status));
  let current = player;
  if (replace.status === 200) {
    board = officiatingStateSchema.parse(await replace.json());
    current = general;
    board = await state(general, "/appointment/response", {
      decision: "ACCEPT",
      expectedRevision: board.revision,
    });
    board = await state(general, "/period", {
      command: "KICKOFF",
      expectedRevision: board.revision,
    });
  } else board = officiatingStateSchema.parse(await kickoff.json());
  const after = await db.officiatingMatch.findUniqueOrThrow({
    where: { playEventId: event.id },
    include: { assignments: true },
  });
  assert.ok(after.kickedOffAt);
  assert.equal((await searchExisting(organizer)).status, 409);
  assert.equal(
    after.assignments.filter((row) => row.status === "ACTIVE")[0]?.officialUserId,
    current.userId,
  );
  assert.equal(
    (
      await request(organizer, "/appointment", {
        mode: "USERNAME",
        username: coach.username,
        expectedRevision: board.revision,
      })
    ).status,
    409,
  );
  assert.deepEqual(
    await db.officiatingMatch.findUniqueOrThrow({
      where: { playEventId: event.id },
      include: { assignments: true },
    }),
    after,
  );
  assert.ok(after.operationalDeadlineAt);
  assert.equal(await expireRefereeBoards(db, after.operationalDeadlineAt), 1);
  board = await state(current);
  assert.equal(board.phase, "FULL_TIME");
  assert.equal(board.viewer.canSealReport, false);
  assert.equal(
    (
      await request(current, "/period", {
        command: "SEAL_REPORT",
        expectedRevision: board.revision,
      })
    ).status,
    409,
  );
  assert.equal(await db.officiatingReport.count({ where: { officiatingMatchId: after.id } }), 0);
  assert.deepEqual(await db.event.findUnique({ where: { id: event.id } }), event);
});
