import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { groupPlayBoardResponseSchema } from "@hooma/contracts/events";
import { getDatabaseClient, PrismaClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createEventApi } from "../packages/frontend/src/events/api.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for Play organizer-record integration tests");
}

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

async function resetDatabase() {
  await db.eventChatMessage.deleteMany();
  await db.eventChatRoom.deleteMany();
  await db.eventCheckIn.deleteMany();
  await db.formationSlot.deleteMany();
  await db.formation.deleteMany();
  await db.eventPlayerInvite.deleteMany();
  await db.eventRsvp.deleteMany();
  await db.playEventDetails.deleteMany();
  await db.watchEventDetails.deleteMany();
  await db.event.deleteMany();
  await db.place.deleteMany();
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
  await db.auditLog.deleteMany();
  await db.userPresentation.deleteMany();
  await db.user.deleteMany();
}

/** Closes the server, then removes this file's rows in dependency order so later files can reset users. */
async function teardown(server: { close(cb: () => void): unknown }) {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await resetDatabase();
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
  return {
    cookie,
    origin: config.WEB_ORIGIN,
    "content-type": "application/json",
  };
}

async function createCommunity(base: string, cookie: string) {
  const response = await fetch(`${base}/api/v1/communities`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({ name: "Check-in Integrity" }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function join(base: string, eventId: string, cookie: string) {
  const response = await fetch(`${base}/api/v1/events/${eventId}/join`, {
    method: "POST",
    headers: headers(cookie),
  });
  assert.equal(response.status, 200);
}

async function expectError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, code);
}

async function createPlay(
  base: string,
  cookie: string,
  communityId: string,
  extra: Record<string, unknown> = {},
  play: Record<string, unknown> = {},
) {
  return fetch(`${base}/api/v1/events`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      communityId,
      type: "PLAY",
      address: "1 Test Street, Tunis",
      title: "Play fix",
      description: "Bring water",
      startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      timezone: "Africa/Tunis",
      capacity: 20,
      waitlistEnabled: true,
      entryFeeMinor: 0,
      play: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE", ...play },
      ...extra,
    }),
  });
}

async function setup() {
  await resetDatabase();
  await db.athletesMembership.deleteMany();
  await db.athletesCommunity.deleteMany();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { server, base: `http://127.0.0.1:${address.port}` };
}

test("Play: past kickoff is rejected, organizer owns attendance, Mine lists all own games", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pfix_founder");
    const player = await register(base, "pfix_player");
    const community = await createCommunity(base, founder.cookie);

    const past = await createPlay(base, founder.cookie, community.id, {
      startsAt: new Date(Date.now() - 3_600_000).toISOString(),
    });
    assert.equal(past.status, 400);

    const created = await createPlay(base, founder.cookie, community.id);
    assert.equal(created.status, 201, await created.clone().text());
    const event = (await created.json()) as { id: string };

    await join(base, event.id, player.cookie);
    const self = await fetch(`${base}/api/v1/events/${event.id}/check-in`, {
      method: "POST",
      headers: headers(player.cookie),
      body: "{}",
    });
    await expectError(self, 409, "EVENT_CHECK_IN_ORGANIZER_ONLY");

    // Before the attendance window opens the organizer cannot mark attended.
    const early = await fetch(
      `${base}/api/v1/events/${event.id}/attendance/${player.userId}/attended`,
      { method: "PUT", headers: headers(founder.cookie) },
    );
    await expectError(early, 409, "EVENT_ATTENDANCE_WINDOW_CLOSED");

    await db.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() + 10 * 60_000) },
    });
    const mark = (cookie: string, method: "PUT" | "DELETE") =>
      fetch(`${base}/api/v1/events/${event.id}/attendance/${player.userId}/attended`, {
        method,
        headers: headers(cookie),
      });
    assert.equal((await mark(player.cookie, "PUT")).status, 403);
    assert.equal((await mark(founder.cookie, "PUT")).status, 204);
    assert.equal((await mark(founder.cookie, "PUT")).status, 204, "marking twice is idempotent");
    const tally = async () =>
      (await new PrismaEventRepository(db).attendanceTallies([player.userId])).get(
        player.userId,
      ) ?? { attended: 0, noShow: 0 };
    assert.deepEqual(await tally(), { attended: 1, noShow: 0 }, "User Card counts the mark once");
    const rsvp = () =>
      db.eventRsvp.findUniqueOrThrow({
        where: { eventId_userId: { eventId: event.id, userId: player.userId } },
      });
    assert.equal((await rsvp()).status, "ATTENDED");
    assert.equal(await db.eventCheckIn.count({ where: { eventId: event.id } }), 0);

    // Accidental organizer mark is correctable and leaves no check-in history behind.
    assert.equal((await mark(founder.cookie, "DELETE")).status, 204);
    assert.equal((await rsvp()).status, "CONFIRMED");
    assert.deepEqual(await tally(), { attended: 0, noShow: 0 }, "undo removes the count");

    // A recorded no-show is never overwritten by an attended mark; it must be cleared first.
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: event.id, userId: player.userId } },
      data: { status: "NO_SHOW" },
    });
    await expectError(await mark(founder.cookie, "PUT"), 409, "EVENT_ATTENDANCE_NOT_ELIGIBLE");
    assert.equal((await rsvp()).status, "NO_SHOW");
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: event.id, userId: player.userId } },
      data: { status: "CONFIRMED" },
    });

    // A genuine check-in row can never be undone by the organizer.
    await db.eventCheckIn.create({ data: { eventId: event.id, userId: player.userId } });
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: event.id, userId: player.userId } },
      data: { status: "ATTENDED", checkedInAt: new Date() },
    });
    await expectError(await mark(founder.cookie, "DELETE"), 409, "EVENT_ATTENDANCE_CHECKED_IN");

    // Mine: creator sees upcoming and past own games, private included; others do not.
    const privateGame = await createPlay(
      base,
      founder.cookie,
      community.id,
      {},
      {
        visibility: "PRIVATE",
      },
    );
    assert.equal(privateGame.status, 201, await privateGame.clone().text());
    const mine = async (cookie: string) => {
      const response = await fetch(`${base}/api/v1/play/managed-events?view=mine`, {
        headers: { cookie },
      });
      assert.equal(response.status, 200);
      return ((await response.json()) as { items: { id: string }[] }).items.map((row) => row.id);
    };
    const privateId = ((await privateGame.json()) as { id: string }).id;
    await db.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() - 5 * 3_600_000) },
    });
    const ids = await mine(founder.cookie);
    assert.ok(ids.includes(event.id), "past own game is listed");
    assert.ok(ids.includes(privateId), "private own game is listed");
    assert.deepEqual(await mine(player.cookie), []);
  } finally {
    await teardown(server);
  }
});

test("Play: community share places the game only in a community the sharer belongs to", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pshare_founder");
    const outsider = await register(base, "pshare_outsider");
    const home = await createCommunity(base, founder.cookie);
    const other = await createCommunity(base, outsider.cookie);

    const privateAudience = await createPlay(
      base,
      founder.cookie,
      home.id,
      {},
      { visibility: "PRIVATE", audience: { kind: "HOOMA", targetId: home.id } },
    );
    assert.equal(privateAudience.status, 400, "private game cannot target a community");

    const created = await createPlay(base, founder.cookie, home.id);
    assert.equal(created.status, 201);
    const event = (await created.json()) as { id: string };
    const share = (cookie: string, targetId: string) =>
      fetch(`${base}/api/v1/events/${event.id}/community-share`, {
        method: "POST",
        headers: headers(cookie),
        body: JSON.stringify({ kind: "HOOMA", targetId }),
      });

    assert.equal((await share(outsider.cookie, home.id)).status, 403, "non-manager refused");
    await expectError(await share(founder.cookie, other.id), 403, "PLAY_SHARE_MEMBER_REQUIRED");
    assert.equal((await share(founder.cookie, home.id)).status, 204);
    assert.equal(
      (await share(founder.cookie, home.id)).status,
      204,
      "same placement is idempotent",
    );
    const details = await db.playEventDetails.findUniqueOrThrow({ where: { eventId: event.id } });
    assert.equal(details.shareHoomaId, home.id);

    const second = await createCommunity(base, founder.cookie);
    await expectError(await share(founder.cookie, second.id), 409, "PLAY_SHARE_ALREADY_PLACED");
  } finally {
    await teardown(server);
  }
});

test("Play: the organizer holds one confirmed seat and is never auto-marked attended", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "porg_founder");
    const community = await createCommunity(base, founder.cookie);
    const created = await createPlay(base, founder.cookie, community.id, { capacity: 2 });
    assert.equal(created.status, 201, await created.clone().text());
    const event = (await created.json()) as { id: string };
    const seat = await db.eventRsvp.findUniqueOrThrow({
      where: { eventId_userId: { eventId: event.id, userId: founder.userId } },
    });
    assert.equal(seat.status, "CONFIRMED");
    assert.equal(seat.checkedInAt, null);
    assert.equal(await db.eventCheckIn.count({ where: { eventId: event.id } }), 0);

    const second = await register(base, "porg_second");
    const third = await register(base, "porg_third");
    await join(base, event.id, second.cookie);
    const full = await fetch(`${base}/api/v1/events/${event.id}/join`, {
      method: "POST",
      headers: headers(third.cookie),
    });
    assert.equal(full.status, 200);
    assert.equal(((await full.json()) as { status: string }).status, "WAITLISTED");

    await db.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() + 10 * 60_000) },
    });
    const self = await fetch(
      `${base}/api/v1/events/${event.id}/attendance/${founder.userId}/attended`,
      { method: "PUT", headers: headers(founder.cookie) },
    );
    await expectError(self, 409, "EVENT_ATTENDANCE_NOT_ELIGIBLE");
    const roster = await fetch(`${base}/api/v1/events/${event.id}/attendance`, {
      headers: headers(founder.cookie),
    });
    const players = (
      (await roster.json()) as { players: { userId: string; isOrganizer: boolean }[] }
    ).players;
    assert.equal(players.find((row) => row.userId === founder.userId)?.isOrganizer, true);
    assert.equal(players.find((row) => row.userId === second.userId)?.isOrganizer, false);
  } finally {
    await teardown(server);
  }
});

test("Attended marking applies to Play only and never writes a Watch RSVP", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pwatch_founder");
    const player = await register(base, "pwatch_player");
    const community = await createCommunity(base, founder.cookie);
    const watch = await db.event.create({
      data: {
        communityId: community.id,
        createdByUserId: founder.userId,
        type: "WATCH",
        title: "Watch",
        startsAt: new Date(Date.now() + 600_000),
        timezone: "Africa/Tunis",
      },
    });
    await db.eventRsvp.create({
      data: { eventId: watch.id, userId: player.userId, status: "CONFIRMED" },
    });
    const repository = new PrismaEventRepository(db);
    assert.equal(await repository.markAttended(watch.id, player.userId), "NOT_ELIGIBLE");
    const rsvp = await db.eventRsvp.findUniqueOrThrow({
      where: { eventId_userId: { eventId: watch.id, userId: player.userId } },
    });
    assert.equal(rsvp.status, "CONFIRMED");
  } finally {
    await teardown(server);
  }
});

test("Play: only the organizer records attended, and Mine lists only games they created", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "porg2_founder");
    const coach = await register(base, "porg2_coach");
    const player = await register(base, "porg2_player");
    const community = await createCommunity(base, founder.cookie);
    await db.communityMembership.create({
      data: { communityId: community.id, userId: coach.userId, role: "COACH" },
    });
    const created = await createPlay(base, founder.cookie, community.id);
    const event = (await created.json()) as { id: string };
    await join(base, event.id, player.cookie);
    await db.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() + 10 * 60_000) },
    });
    const coachMark = await fetch(
      `${base}/api/v1/events/${event.id}/attendance/${player.userId}/attended`,
      { method: "PUT", headers: headers(coach.cookie) },
    );
    await expectError(coachMark, 403, "EVENT_MANAGE_FORBIDDEN");
    assert.equal(
      (
        await db.eventRsvp.findUniqueOrThrow({
          where: { eventId_userId: { eventId: event.id, userId: player.userId } },
        })
      ).status,
      "CONFIRMED",
    );

    // A coach's Mine must not list a game the founder created in that community.
    const coachMine = await fetch(`${base}/api/v1/play/managed-events?view=mine`, {
      headers: { cookie: coach.cookie },
    });
    const ids = ((await coachMine.json()) as { items: { id: string }[] }).items.map(
      (row) => row.id,
    );
    assert.equal(ids.includes(event.id), false);
  } finally {
    await teardown(server);
  }
});

test("Mine pages through every own game and never shows a coach a founder's private game", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pmine_founder");
    const coach = await register(base, "pmine_coach");
    const community = await createCommunity(base, founder.cookie);
    await db.communityMembership.create({
      data: { communityId: community.id, userId: coach.userId, role: "COACH" },
    });
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const created = await createPlay(base, founder.cookie, community.id, {
        startsAt: new Date(Date.now() + (index + 2) * 3_600_000).toISOString(),
      });
      assert.equal(created.status, 201, await created.clone().text());
      ids.push(((await created.json()) as { id: string }).id);
    }
    const privateGame = await createPlay(
      base,
      founder.cookie,
      community.id,
      {},
      {
        visibility: "PRIVATE",
      },
    );
    const privateId = ((await privateGame.json()) as { id: string }).id;

    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const query = `view=mine&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      const response = await fetch(`${base}/api/v1/play/managed-events?${query}`, {
        headers: { cookie: founder.cookie },
      });
      assert.equal(response.status, 200);
      const page = (await response.json()) as {
        items: { id: string }[];
        nextCursor: string | null;
      };
      collected.push(...page.items.map((row) => row.id));
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual([...collected].sort(), [...ids, privateId].sort());

    const coachMine = await fetch(`${base}/api/v1/play/managed-events?view=mine`, {
      headers: { cookie: coach.cookie },
    });
    const coachPage = (await coachMine.json()) as { items: { id: string }[] };
    assert.deepEqual(coachPage.items, []);

    const badCursor = await fetch(
      `${base}/api/v1/play/managed-events?view=mine&cursor=${encodeURIComponent("not-a-cursor")}`,
      { headers: { cookie: founder.cookie } },
    );
    assert.equal(badCursor.status, 404);
  } finally {
    await teardown(server);
  }
});

test("Play community share: create-time and post-publish, HOOMA and Athletes, read back by a second member", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pshr_founder");
    const member = await register(base, "pshr_member");
    const outsider = await register(base, "pshr_outsider");
    const home = await createCommunity(base, founder.cookie);
    await db.communityMembership.create({
      data: { communityId: home.id, userId: member.userId, role: "MEMBER" },
    });
    const athletes = await db.athletesCommunity.create({
      data: {
        slug: `pshr-${founder.userId}`,
        name: "Pshr Athletes",
        sport: "CYCLING",
        createdByUserId: founder.userId,
        memberships: {
          create: [
            { userId: founder.userId, role: "FOUNDER" },
            { userId: member.userId, role: "MEMBER" },
          ],
        },
      },
    });
    const readBack = async (kind: "HOOMA" | "ATHLETES", targetId: string, cookie: string) => {
      const path = `${base}/api/v1/events/shared-with/${kind}/${targetId}`;
      const response = await fetch(path, {
        headers: { cookie },
      });
      assert.equal(response.status, 200, await response.clone().text());
      const legacyIds = ((await response.json()) as { items: { id: string }[] }).items.map(
        (row) => row.id,
      );
      const board = await fetch(`${path}?view=board`, { headers: { cookie } });
      assert.equal(board.status, 200, await board.clone().text());
      const { items } = groupPlayBoardResponseSchema.parse(await board.json());
      assert.deepEqual(
        items.map(({ id }) => id),
        legacyIds,
      );
      return legacyIds;
    };

    // 1. Create-time share to a HOOMA community.
    const createTime = await createPlay(
      base,
      founder.cookie,
      home.id,
      {},
      {
        audience: { kind: "HOOMA", targetId: home.id },
      },
    );
    assert.equal(createTime.status, 201, await createTime.clone().text());
    const createTimeId = ((await createTime.json()) as { id: string }).id;
    assert.ok((await readBack("HOOMA", home.id, member.cookie)).includes(createTimeId));

    const placeMatch = (eventId: string, kind: "HOOMA" | "ATHLETES", targetId: string) =>
      fetch(`${base}/api/v1/events/${eventId}/community-share`, {
        method: "POST",
        headers: headers(founder.cookie),
        body: JSON.stringify({ kind, targetId }),
      });
    const postHooma = await createPlay(base, founder.cookie, home.id);
    assert.equal(postHooma.status, 201);
    const { id: postHoomaId } = (await postHooma.json()) as { id: string };
    assert.equal((await placeMatch(postHoomaId, "HOOMA", home.id)).status, 204);
    assert.ok((await readBack("HOOMA", home.id, member.cookie)).includes(postHoomaId));

    // 2. Post-publish share to an Athletes community and preserve placement on retry.
    const postPublish = await createPlay(base, founder.cookie, home.id);
    const postId = ((await postPublish.json()) as { id: string }).id;
    const share = await placeMatch(postId, "ATHLETES", athletes.id);
    assert.equal(share.status, 204);
    assert.ok((await readBack("ATHLETES", athletes.id, member.cookie)).includes(postId));
    assert.equal((await placeMatch(postId, "ATHLETES", athletes.id)).status, 204);
    await expectError(await placeMatch(postId, "HOOMA", home.id), 409, "PLAY_SHARE_ALREADY_PLACED");
    assert.ok((await readBack("ATHLETES", athletes.id, member.cookie)).includes(postId));
    assert.ok(!(await readBack("HOOMA", home.id, member.cookie)).includes(postId));

    // 3. Outsiders cannot read a community's shared games, and cannot share into it.
    const outsiderRead = await fetch(`${base}/api/v1/events/shared-with/ATHLETES/${athletes.id}`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(outsiderRead.status, 403);

    // 4. A private match refuses a community share, through the API.
    const privateGame = await createPlay(
      base,
      founder.cookie,
      home.id,
      {},
      {
        visibility: "PRIVATE",
      },
    );
    const privateId = ((await privateGame.json()) as { id: string }).id;
    const privateShare = await fetch(`${base}/api/v1/events/${privateId}/community-share`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ kind: "HOOMA", targetId: home.id }),
    });
    await expectError(privateShare, 409, "PLAY_SHARE_UNAVAILABLE");
    assert.equal((await readBack("HOOMA", home.id, member.cookie)).includes(privateId), false);
  } finally {
    await teardown(server);
  }
});

test("Play board filters unavailable games before the kickoff cap and projects only viewer-safe facts", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "playboard_founder");
    const member = await register(base, "playboard_member");
    const attendee = await register(base, "playboard_attendee");
    const home = await createCommunity(base, founder.cookie);
    await db.communityMembership.create({
      data: { communityId: home.id, userId: member.userId, role: "MEMBER" },
    });

    const firstKickoff = Date.now() + 2 * 3_600_000;
    const matches: { id: string; startsAt: string }[] = [];
    for (let index = 0; index < 33; index++) {
      const kickoffOffset = index === 3 ? 0 : Math.max(0, index - 1);
      const startsAt = new Date(firstKickoff + kickoffOffset * 3_600_000).toISOString();
      const response = await createPlay(
        base,
        founder.cookie,
        home.id,
        { title: `Board match ${index}`, startsAt, capacity: 2 },
        { audience: { kind: "HOOMA", targetId: home.id } },
      );
      assert.equal(response.status, 201, await response.clone().text());
      matches.push({ id: ((await response.json()) as { id: string }).id, startsAt });
    }

    const [limited, waitlisted, full, uncapped, noShow, paid, memberJoined, archived, cancelled] =
      matches.map(({ id }) => id);
    assert.ok(
      limited &&
        waitlisted &&
        full &&
        uncapped &&
        noShow &&
        paid &&
        memberJoined &&
        archived &&
        cancelled,
    );
    const setEvent = (id: string, data: Parameters<typeof db.event.update>[0]["data"]) =>
      db.event.update({ where: { id }, data });
    await setEvent(limited, { capacity: 3 });
    await setEvent(memberJoined, { capacity: 3 });
    await setEvent(full, { waitlistEnabled: false });
    await setEvent(uncapped, {
      capacity: null,
      venueName: "Municipal pitch",
      address: "Fixture private street address",
    });
    await setEvent(paid, { entryFeeMinor: 500n });
    await setEvent(cancelled, { waitlistEnabled: false });
    const cover = "https://example.test/approved-cover.webp";
    const place = await db.place.create({
      data: {
        slug: "board-pitch",
        name: "Approved pitch",
        address: "Fixture private venue address",
        suggestedByUserId: founder.userId,
        moderationStatus: "APPROVED",
        images: {
          create: [
            { imageUrl: "https://example.test/second.webp", sortOrder: 1 },
            { imageUrl: cover, sortOrder: 0, objectKey: "fixture-private-object-key" },
          ],
        },
      },
    });
    const archivedPlace = await db.place.create({
      data: {
        slug: "archived-board-pitch",
        name: "Archived fixture place",
        address: "Fixture private street address",
        suggestedByUserId: founder.userId,
        moderationStatus: "APPROVED",
        archivedAt: new Date(),
        images: { create: { imageUrl: "https://example.test/archived-cover.webp" } },
      },
    });
    await setEvent(limited, { placeId: place.id });
    await setEvent(waitlisted, { placeId: place.id });
    await setEvent(archived, { placeId: archivedPlace.id });
    await db.eventRsvp.createMany({
      data: [
        { eventId: limited, userId: attendee.userId, status: "WAITLISTED", waitlistSequence: 1n },
        { eventId: waitlisted, userId: attendee.userId, status: "ATTENDED" },
        { eventId: full, userId: attendee.userId, status: "CONFIRMED" },
        { eventId: noShow, userId: member.userId, status: "NO_SHOW" },
        { eventId: cancelled, userId: member.userId, status: "CANCELLED" },
      ],
    });
    await join(base, memberJoined, member.cookie);

    const path = `${base}/api/v1/events/shared-with/HOOMA/${home.id}`;
    const readBoard = async (cookie: string) => {
      const response = await fetch(`${path}?view=board`, { headers: { cookie } });
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const raw = await response.text();
      assert.doesNotMatch(
        raw,
        /fixture-private-object-key|Fixture private|archived-cover|playboard_attendee/,
      );
      return groupPlayBoardResponseSchema.parse(JSON.parse(raw)).items;
    };
    const readPublicPlay = async (limit: number) => {
      const response = await fetch(`${base}/api/v1/play/open-matches?limit=${limit}&available=1`, {
        headers: headers(member.cookie),
      });
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()).items.map(({ id }: { id: string }) => id);
    };
    await db.community.update({ where: { id: home.id }, data: { visibility: "PUBLIC" } });
    const readHomepagePlay = async (limit: number) => {
      const response = await fetch(`${base}/api/public/v1/discovery/now?limit=${limit}`);
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()).items
        .filter(({ activityType }: { activityType: string }) => activityType === "PLAY_EVENT")
        .map(({ sourceId }: { sourceId: string }) => sourceId);
    };
    const items = await readBoard(member.cookie);
    for (const read of [readPublicPlay, readHomepagePlay]) {
      const ids = await read(3);
      assert.equal(ids.length, 3, "closed matches must not consume the result cap");
      assert.ok(!ids.includes(full) && !ids.includes(waitlisted));
    }
    const client = createEventApi({ baseUrl: base, getHeaders: () => ({ cookie: member.cookie }) });
    assert.deepEqual(await client.sharedPlayBoard({ kind: "HOOMA", targetId: home.id }), {
      items,
    });
    const sorted = [...matches].sort(
      (left, right) => left.startsAt.localeCompare(right.startsAt) || (left.id < right.id ? -1 : 1),
    );
    const expected = sorted.filter(({ id }) => id !== full && id !== waitlisted).slice(0, 30);
    assert.deepEqual(
      items.map(({ id, startsAt }) => ({ id, startsAt })),
      expected,
    );
    assert.equal(
      items.some(({ id }) => id === matches.at(-1)?.id),
      false,
    );

    const legacy = await fetch(path, { headers: { cookie: member.cookie } });
    assert.equal(legacy.status, 200);
    assert.deepEqual(await legacy.json(), {
      items: sorted.slice(0, 30).map(({ id, startsAt }) => ({
        id,
        title: `Board match ${matches.findIndex((match) => match.id === id)}`,
        startsAt,
        timezone: "Africa/Tunis",
      })),
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    assert.deepEqual(byId.get(limited)?.availability, { kind: "LIMITED", remainingSeats: 2 });
    assert.equal(byId.get(limited)?.format, "FIVE_V_FIVE");
    assert.equal(byId.get(limited)?.venueLabel, "Approved pitch");
    assert.equal(byId.get(limited)?.coverUrl, cover);
    assert.equal(byId.has(waitlisted), false);
    assert.equal(byId.has(full), false);
    assert.deepEqual(byId.get(uncapped)?.availability, { kind: "UNCAPPED" });
    assert.equal(byId.get(uncapped)?.venueLabel, "Municipal pitch");
    assert.equal(byId.get(uncapped)?.coverUrl, null);
    assert.equal(byId.get(uncapped)?.joinStatus, "CAN_JOIN");
    assert.equal(byId.get(noShow)?.joinStatus, "UNAVAILABLE");
    assert.equal(byId.get(paid)?.joinStatus, "UNAVAILABLE");
    assert.equal(byId.get(memberJoined)?.joinStatus, "JOINED");
    assert.equal(byId.get(cancelled)?.joinStatus, "CAN_JOIN");
    assert.equal(byId.get(archived)?.venueLabel, null);
    assert.equal(byId.get(archived)?.coverUrl, null);
    assert.equal(
      (await readBoard(founder.cookie)).find(({ id }) => id === limited)?.joinStatus,
      "UNAVAILABLE",
    );

    const joinAttempt = (id: string, cookie: string) =>
      fetch(`${base}/api/v1/events/${id}/join`, {
        method: "POST",
        headers: headers(cookie),
      });
    const readAttendance = async () => ({
      tallies: [
        ...(await new PrismaEventRepository(db).attendanceTallies([
          founder.userId,
          member.userId,
          attendee.userId,
        ])),
      ],
      checkIns: await db.eventCheckIn.count(),
      attended: await db.eventRsvp.findMany({
        where: { status: "ATTENDED" },
        orderBy: { id: "asc" },
        select: { eventId: true, userId: true, checkedInAt: true },
      }),
    });
    const beforeAttendance = await readAttendance();
    const repeated = await Promise.all([
      joinAttempt(limited, member.cookie),
      joinAttempt(limited, member.cookie),
    ]);
    for (const response of repeated) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: "CONFIRMED" });
    }
    const joined = (await readBoard(member.cookie)).find(({ id }) => id === limited);
    assert.equal(joined?.joinStatus, "JOINED");
    assert.deepEqual(joined?.availability, { kind: "LIMITED", remainingSeats: 1 });
    assert.equal(
      await db.eventRsvp.count({
        where: { eventId: limited, userId: member.userId, status: "CONFIRMED" },
      }),
      1,
    );

    await setEvent(cancelled, { status: "CANCELLED" });
    await expectError(await joinAttempt(cancelled, member.cookie), 404, "EVENT_NOT_FOUND");
    assert.ok(!(await readBoard(member.cookie)).some(({ id }) => id === cancelled));
    assert.equal(
      (
        await db.eventRsvp.findUniqueOrThrow({
          where: { eventId_userId: { eventId: cancelled, userId: member.userId } },
        })
      ).status,
      "CANCELLED",
    );

    await expectError(await joinAttempt(paid, member.cookie), 409, "EVENT_PAYMENTS_NOT_ENABLED");
    await expectError(await joinAttempt(full, member.cookie), 409, "EVENT_FULL");
    await expectError(await joinAttempt(noShow, member.cookie), 409, "EVENT_NOT_ACTIVE");
    await expectError(
      await joinAttempt(limited, founder.cookie),
      409,
      "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
    );
    const waiting = await joinAttempt(waitlisted, member.cookie);
    assert.equal(waiting.status, 200);
    assert.deepEqual(await waiting.json(), { status: "WAITLISTED" });
    assert.equal(
      (await readBoard(member.cookie)).some(({ id }) => id === waitlisted),
      false,
    );
    assert.deepEqual(await readAttendance(), beforeAttendance);

    // Free a seat via the real route; discovery must backfill and include this game again.
    const withdraw = await fetch(`${base}/api/v1/events/${full}/rsvp`, {
      method: "DELETE",
      headers: headers(attendee.cookie),
    });
    assert.equal(withdraw.status, 200);
    assert.ok((await readPublicPlay(30)).includes(full));
    assert.ok((await readHomepagePlay(30)).includes(full));
    const reopened = (await readBoard(member.cookie)).find(({ id }) => id === full);
    assert.deepEqual(reopened?.availability, { kind: "LIMITED", remainingSeats: 1 });

    // The board drops a game at the exact instant of kickoff; old RSVP readbacks still work.
    const kickoff = new Date(Date.now() - 1_000);
    await setEvent(full, { startsAt: kickoff });
    await setEvent(memberJoined, { startsAt: kickoff });
    assert.ok(!(await readPublicPlay(30)).includes(full));
    assert.ok(!(await readHomepagePlay(30)).includes(full));
    const singleConnectionUrl = new URL(databaseUrl);
    singleConnectionUrl.searchParams.set("connection_limit", "1");
    const zonedDb = new PrismaClient({ datasourceUrl: singleConnectionUrl.href });
    try {
      // HOOMA stores UTC instants in timestamp columns. Applying the server's session zone
      // at comparison time would hide a game one hour before its actual Tunis kickoff.
      await zonedDb.$executeRaw`SET TIME ZONE 'Africa/Tunis'`;
      const repository = new PrismaEventRepository(zonedDb);
      const group = { kind: "HOOMA", targetId: home.id } as const;
      const beforeKickoff = await repository.listSharedPlayBoard(
        member.userId,
        group,
        new Date(kickoff.getTime() - 1),
      );
      assert.equal(
        beforeKickoff.some(({ match }) => match.id === full),
        true,
      );
      const atKickoff = await repository.listSharedPlayBoard(member.userId, group, kickoff);
      assert.equal(
        atKickoff.some(({ match }) => match.id === full || match.id === memberJoined),
        false,
      );
    } finally {
      await zonedDb.$disconnect();
    }
    assert.equal(
      (await readBoard(member.cookie)).some(({ id }) => id === full),
      false,
    );
    await expectError(await joinAttempt(full, member.cookie), 409, "EVENT_NOT_ACTIVE");
    await expectError(await joinAttempt(full, attendee.cookie), 409, "EVENT_NOT_ACTIVE");
    const retry = await joinAttempt(memberJoined, member.cookie);
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { status: "CONFIRMED" });
    const rsvp = await fetch(`${base}/api/v1/events/${memberJoined}/rsvp`, {
      headers: headers(member.cookie),
    });
    assert.equal(rsvp.status, 200);
    assert.equal((await rsvp.json()).rsvp.status, "CONFIRMED");
    const lateRsvp = await fetch(`${base}/api/v1/events/${full}/rsvp`, {
      headers: headers(member.cookie),
    });
    assert.equal(lateRsvp.status, 200);
    assert.equal((await lateRsvp.json()).actions.canJoin, false);
  } finally {
    await teardown(server);
  }
});

test("Attended is never recorded on a cancelled Play game, and an empty limit uses the default", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "pcancel_founder");
    const player = await register(base, "pcancel_player");
    const community = await createCommunity(base, founder.cookie);
    const created = await createPlay(base, founder.cookie, community.id);
    const event = (await created.json()) as { id: string };
    await join(base, event.id, player.cookie);
    await db.event.update({
      where: { id: event.id },
      data: { status: "CANCELLED", startsAt: new Date(Date.now() + 10 * 60_000) },
    });
    const repository = new PrismaEventRepository(db);
    assert.equal(await repository.markAttended(event.id, player.userId), "NOT_ELIGIBLE");
    assert.equal(
      (
        await db.eventRsvp.findUniqueOrThrow({
          where: { eventId_userId: { eventId: event.id, userId: player.userId } },
        })
      ).status,
      "CONFIRMED",
    );

    const live = await createPlay(base, founder.cookie, community.id, {
      startsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
    });
    assert.equal(live.status, 201, await live.clone().text());
    const page = await fetch(`${base}/api/v1/play/managed-events?view=mine&limit=`, {
      headers: { cookie: founder.cookie },
    });
    assert.equal(page.status, 200);
    const body = (await page.json()) as { items: { id: string }[] };
    // A limit of 0 would return no items; the empty value must fall back to the default page size.
    assert.equal(body.items.length, 1, "an empty limit falls back to the default page size");
  } finally {
    await teardown(server);
  }
});

test("User Card shows attended and no-show totals that follow the organizer's record", async () => {
  const { server, base } = await setup();
  try {
    const founder = await register(base, "c2_founder");
    const player = await register(base, "c2_player");
    const community = await createCommunity(base, founder.cookie);
    const created = await createPlay(base, founder.cookie, community.id);
    assert.equal(created.status, 201, await created.clone().text());
    const event = (await created.json()) as { id: string };
    await join(base, event.id, player.cookie);
    await db.event.update({
      where: { id: event.id },
      data: { startsAt: new Date(Date.now() + 10 * 60_000) },
    });

    const card = async () => {
      const response = await fetch(`${base}/api/public/v1/profiles/c2_player`);
      assert.equal(response.status, 200);
      const body = (await response.json()) as {
        playAttendance?: { attended: number; noShows: number };
      };
      return body.playAttendance;
    };
    const record = (verb: "PUT" | "DELETE", kind: "attended" | "no-show") =>
      fetch(`${base}/api/v1/events/${event.id}/attendance/${player.userId}/${kind}`, {
        method: verb,
        headers: headers(founder.cookie),
      });

    assert.deepEqual(await card(), { attended: 0, noShows: 0 });
    assert.equal((await record("PUT", "attended")).status, 204);
    assert.deepEqual(await card(), { attended: 1, noShows: 0 }, "mark counts once");
    assert.equal((await record("PUT", "attended")).status, 204);
    assert.deepEqual(await card(), { attended: 1, noShows: 0 }, "a second mark adds nothing");
    assert.equal((await record("DELETE", "attended")).status, 204);
    assert.deepEqual(await card(), { attended: 0, noShows: 0 }, "undo removes the count");

    // No-shows open only after the game has ended; attendance stays open for 24 hours after.
    await db.event.update({
      where: { id: event.id },
      data: {
        startsAt: new Date(Date.now() - 2 * 3_600_000),
        endsAt: new Date(Date.now() - 30 * 60_000),
      },
    });
    assert.equal((await record("PUT", "no-show")).status, 204);
    assert.deepEqual(await card(), { attended: 0, noShows: 1 }, "no-show is counted");
    assert.equal((await record("DELETE", "no-show")).status, 204);
    assert.deepEqual(await card(), { attended: 0, noShows: 0 }, "clearing no-show returns to zero");
  } finally {
    await teardown(server);
  }
});
