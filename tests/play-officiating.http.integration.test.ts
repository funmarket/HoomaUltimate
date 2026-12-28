import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { officiatingStateSchema } from "@hooma/contracts/officiating";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { expireRefereeBoards } from "../apps/api/src/bootstrap/referee-expiration.js";
import { createPitchBookingEventCancelHandler } from "../apps/worker/src/events/pitch-booking-event-cancel.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { PrismaTeamGameOfficialResultWriter } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-official-result.writer.js";

const db = getDatabaseClient();
test("Play creates, appoints and replaces referees under Event owner lock and finalizes Events-owned official results", async (t) => {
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
  // Registered before any game exists, so a failing assertion cannot leave rows behind.
  t.after(async () => {
    await db.playOfficialResult.deleteMany({ where: { event: { communityId: community.id } } });
    await db.officiatingMatch.deleteMany({ where: { playEvent: { communityId: community.id } } });
    await db.event.deleteMany({ where: { communityId: community.id } });
    await db.community.delete({ where: { id: community.id } });
  });
  await db.communityMembership.createMany({
    data: [
      { communityId: community.id, userId: manager.userId, role: "FOUNDER" },
      { communityId: community.id, userId: coach.userId, role: "COACH" },
      { communityId: community.id, userId: organizer.userId, role: "COACH" },
    ],
  });
  const startsAt = new Date(Date.now() + 3_600_000).toISOString();
  const create = (
    user: { cookie: string },
    title: string,
    username?: string,
    visibility: "OPEN" | "PRIVATE" = "PRIVATE",
  ) =>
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
        address: "1 Test Street, Tunis",
        title,
        startsAt,
        timezone: "UTC",
        play: {
          pitchType: "FIVE_A_SIDE",
          format: "FIVE_V_FIVE",
          visibility,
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
  const search = (query: string, user?: { cookie: string }) =>
    fetch(
      `${origin}/api/v1/events/referee/candidates?${new URLSearchParams({ query, communityId: community.id })}`,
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
  assert.equal((await create(outsider, "Unauthorized game", general.username)).status, 403);
  assert.equal((await create(organizer, "Disabled appointee", disabled.username)).status, 422);
  assert.equal(await db.event.count({ where: { communityId: community.id } }), 0);

  // A handle nobody holds publishes the game with a claimable invite and no appointment.
  const missing = `missing_${suffix}`;
  const invited = await create(organizer, "Invited referee", missing);
  assert.equal(invited.status, 201, await invited.clone().text());
  const invitedBoard = await db.officiatingMatch.findFirstOrThrow({
    where: { playEventId: (await invited.json()).id as string },
  });
  assert.equal(
    await db.officiatingAssignment.count({ where: { officiatingMatchId: invitedBoard.id } }),
    0,
  );
  assert.deepEqual(
    await db.officiatingRefereeInvite.findMany({
      where: { officiatingMatchId: invitedBoard.id },
      select: { handle: true, claimedByUserId: true, revokedAt: true },
    }),
    [{ handle: missing, claimedByUserId: null, revokedAt: null }],
  );

  const unassigned = await create(organizer, "No referee");
  assert.equal(unassigned.status, 201, await unassigned.clone().text());
  const unassignedId = (await unassigned.json()).id as string;
  assert.equal(await db.officiatingMatch.count({ where: { playEventId: unassignedId } }), 0);
  const untrackedComplete = await fetch(`${origin}/api/v1/events/${unassignedId}/complete`, {
    method: "POST",
    headers: { origin: config.WEB_ORIGIN, cookie: organizer.cookie },
  });
  assert.equal(untrackedComplete.status, 200, await untrackedComplete.clone().text());
  assert.equal(await db.playOfficialResult.count({ where: { eventId: unassignedId } }), 0);

  const created = await create(organizer, "Play Board", `@${general.username}`);
  assert.equal(created.status, 201, await created.clone().text());
  const eventId = (await created.json()).id as string;
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  await db.eventRsvp.createMany({
    data: [player].map(({ userId }) => ({ eventId, userId, status: "CONFIRMED" })), // the organizer is seated on create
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
  const request = (
    user: { cookie: string },
    suffix = "",
    body?: object,
    method = "POST",
    boardPath = path,
  ) =>
    fetch(origin + boardPath + suffix, {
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
  board = await state(current, "/period", {
    command: "PAUSE",
    expectedRevision: board.revision,
  });
  assert.ok(board.pausedAt);
  const pausedBoard = await db.officiatingMatch.findUniqueOrThrow({ where: { id: after.id } });
  assert.ok(pausedBoard.operationalDeadlineAt);
  assert.equal(
    await expireRefereeBoards(db, new Date(pausedBoard.operationalDeadlineAt.getTime() - 1)),
    0,
  );
  assert.equal(await expireRefereeBoards(db, pausedBoard.operationalDeadlineAt), 1);
  board = await state(current);
  assert.equal(board.phase, "FULL_TIME");
  assert.equal(board.viewer.canSealReport, true);
  assert.equal(board.report?.status, "SUBMITTED");
  assert.equal(await db.playOfficialResult.count({ where: { eventId: event.id } }), 0);
  assert.ok(board.reviewDeadlineAt);
  assert.equal(
    await expireRefereeBoards(db, new Date(new Date(board.reviewDeadlineAt).getTime() - 1)),
    0,
  );
  assert.ok(board.report.id);
  assert.deepEqual(await db.event.findUnique({ where: { id: event.id } }), event);

  assert.equal(await expireRefereeBoards(db, new Date(board.reviewDeadlineAt)), 1);
  const workerResult = await db.playOfficialResult.findUniqueOrThrow({
    where: { eventId: event.id },
  });
  assert.deepEqual([workerResult.homeScore, workerResult.awayScore], [0, 0]);
  assert.equal((await state(current)).report?.status, "CONFIRMED");

  const extraPlayers = await Promise.all(
    Array.from({ length: 7 }, (_, index) => session(`side${index}`)),
  );
  const players = [organizer, ...extraPlayers];
  for (const [homeCount, awayCount] of [
    [0, 0],
    [3, 0],
    [4, 4],
  ] as const) {
    await t.test(`Play kickoff with ${homeCount} Home and ${awayCount} Away starters`, async () => {
      const usePublicJourney = homeCount === 3 && awayCount === 0;
      const response = await create(
        organizer,
        "Street soccer",
        general.username,
        usePublicJourney ? "OPEN" : "PRIVATE",
      );
      assert.equal(response.status, 201, await response.clone().text());
      const { id } = (await response.json()) as { id: string };
      const boardPath = `/api/v1/events/${id}/referee`;
      const call = (user: { cookie: string }, suffix = "", body?: object) =>
        request(user, suffix, body, "POST", boardPath);
      async function read(user: { cookie: string }, suffix = "", body?: object) {
        const result = await call(user, suffix, body);
        assert.equal(result.status, 200, await result.clone().text());
        return officiatingStateSchema.parse(await result.json());
      }
      const lineup = players.slice(0, homeCount + awayCount);
      if (usePublicJourney) {
        for (const member of lineup.filter(({ userId }) => userId !== organizer.userId)) {
          const joined = await request(member, `/${id}/join`, {}, "POST", "/api/v1/events");
          assert.equal(joined.status, 200, await joined.clone().text());
          assert.equal(
            (await db.eventRsvp.findFirstOrThrow({ where: { eventId: id, userId: member.userId } }))
              .status,
            "CONFIRMED",
          );
          const current = await request(
            member,
            "",
            undefined,
            "GET",
            "/api/v1/officiating/records/me",
          );
          assert.equal(current.status, 200, await current.clone().text());
          const joinedRead = await current.json();
          assert.equal(joinedRead.scoreHasOutcomes, false);
          assert.equal(joinedRead.hoomaScore, 50);
        }
      } else {
        await db.eventRsvp.createMany({
          data: extraPlayers.map(({ userId }) => ({ eventId: id, userId, status: "CONFIRMED" })),
        });
      }
      const formation = usePublicJourney
        ? await (async () => {
            const body = {
              name: "Published sides",
              format: "FIVE_V_FIVE",
              published: true,
              slots: ["A", "B"].flatMap((team) =>
                Array.from({ length: 5 }, (_, index) => ({
                  userId: team === "A" ? (lineup[index]?.userId ?? null) : null,
                  team,
                  position: index === 0 ? "GK" : "ANY",
                  label: `${team}${index + 1}`,
                  x: 10 + index * 15,
                  y: team === "A" ? 72 : 24,
                })),
              ),
            };
            const published = await request(
              organizer,
              `/${id}/formations`,
              body,
              "POST",
              "/api/v1/events",
            );
            assert.equal(published.status, 201, await published.clone().text());
            return (await published.json()) as { id: string };
          })()
        : lineup.length
          ? await db.formation.create({
              data: {
                eventId: id,
                createdByUserId: organizer.userId,
                name: "Published sides",
                format: "FIVE_V_FIVE",
                published: true,
                slots: {
                  create: lineup.map(({ userId }, index) => ({
                    userId,
                    team: index < homeCount ? "A" : "B",
                    position: "GK",
                    label: String(index + 1),
                    x: 0,
                    y: 0,
                  })),
                },
              },
            })
          : null;
      const pending = await read(general);
      const kickoff = (expectedRevision: number) => ({ command: "KICKOFF", expectedRevision });
      assert.equal(pending.viewer.canKickoff, false);
      for (const user of [general, outsider]) {
        assert.ok(
          [403, 404, 409].includes((await call(user, "/period", kickoff(pending.revision))).status),
        );
      }
      const ready = await read(general, "/appointment/response", {
        decision: "ACCEPT",
        expectedRevision: pending.revision,
      });
      assert.equal(ready.viewer.canKickoff, true);
      assert.equal(ready.preparation?.kickoffBlockedBy, null);
      assert.equal(ready.preparation?.rosterReady, homeCount > 0 && awayCount > 0);
      assert.equal(ready.preparation?.roster?.HOME.length ?? 0, homeCount);
      assert.equal(ready.preparation?.roster?.AWAY.length ?? 0, awayCount);
      const started = await read(general, "/period", kickoff(ready.revision));
      assert.equal(started.phase, "FIRST_HALF");
      if (formation) await db.formationSlot.deleteMany({ where: { formationId: formation.id } });
      const frozen = await read(general);
      assert.deepEqual(
        frozen.lineup.home.players.map(({ userId }) => userId).sort(),
        lineup
          .slice(0, homeCount)
          .map(({ userId }) => userId)
          .sort(),
      );
      assert.deepEqual(
        frozen.lineup.away.players.map(({ userId }) => userId).sort(),
        lineup
          .slice(homeCount)
          .map(({ userId }) => userId)
          .sort(),
      );
      assert.equal(
        (await db.playEventDetails.findUniqueOrThrow({ where: { eventId: id } })).format,
        "FIVE_V_FIVE",
      );
      assert.equal(await db.eventRsvp.count({ where: { eventId: id, status: "ATTENDED" } }), 0);
      if (homeCount === 0) {
        const clock = await db.officiatingMatch.findUniqueOrThrow({ where: { playEventId: id } });
        assert.ok(clock.operationalDeadlineAt);
        assert.equal(await expireRefereeBoards(db, clock.operationalDeadlineAt), 1);
        const zeroReview = await read(general);
        assert.ok(zeroReview.reviewDeadlineAt && zeroReview.report?.id);
        const [manual] = await Promise.all([
          call(general, "/period", {
            command: "SEAL_REPORT",
            reportId: zeroReview.report.id,
            expectedRevision: zeroReview.revision,
          }),
          expireRefereeBoards(db, new Date(zeroReview.reviewDeadlineAt)),
        ]);
        assert.equal(manual.status, 200, await manual.clone().text());
        assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 1);
        return;
      }
      if (awayCount > 0) {
        // This is the shape left by the old Play cutoff. It carries no review to seal.
        await db.officiatingMatch.update({
          where: { playEventId: id },
          data: {
            phase: "FULL_TIME",
            periodStartedAt: null,
            operationalDeadlineAt: null,
            timedOutAt: new Date(),
          },
        });
        const legacy = await read(general);
        assert.equal(legacy.report, null);
        assert.equal(legacy.viewer.canSealReport, false);
        assert.equal(await expireRefereeBoards(db), 0);
        assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
        return;
      }

      const foul = await read(general, "/events", {
        kind: "FOUL",
        side: "AWAY",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: frozen.revision,
      });
      const card = await read(general, "/events", {
        kind: "CARD",
        side: "AWAY",
        playerUserId: null,
        cardKind: "YELLOW",
        foulEventId: foul.timeline[0]?.id,
        commandKey: randomUUID(),
        expectedRevision: foul.revision,
      });
      const participant = extraPlayers[0]!;
      const privateRecords = (user: { cookie: string }, query = "") =>
        request(user, query, undefined, "GET", "/api/v1/officiating/records/me");
      const publicCard = () =>
        request(outsider, "", undefined, "GET", `/api/public/v1/profiles/${participant.username}`);
      await db.user.update({ where: { id: participant.userId }, data: { identities: ["PLAYER"] } });
      await db.playerProfile.create({
        data: {
          userId: participant.userId,
          skillLevel: "MIXED",
          preferredPositions: [],
          overallRating: 77,
        },
      });
      assert.equal((await (await privateRecords(participant)).json()).hoomaScore, 50);
      const baselineCard = await publicCard();
      assert.equal(baselineCard.status, 200);
      const baselineCardBody = await baselineCard.json();
      assert.equal(baselineCardBody.player.overallRating, 50);
      assert.equal(baselineCardBody.scoreHasOutcomes, false);
      // Kickoff already froze a tracked lineup, so zero recorded goals is authoritative.
      assert.equal(baselineCardBody.goalsScored, 0);
      const credited = await read(general, "/events", {
        kind: "GOAL",
        side: "HOME",
        playerUserId: participant.userId,
        commandKey: randomUUID(),
        expectedRevision: card.revision,
      });
      const named = await read(general, "/events", {
        kind: "CARD",
        side: "HOME",
        playerUserId: participant.userId,
        cardKind: "YELLOW",
        foulEventId: null,
        commandKey: randomUUID(),
        expectedRevision: credited.revision,
      });
      const liveResponse = await privateRecords(participant);
      assert.equal(liveResponse.status, 200, await liveResponse.clone().text());
      assert.equal(liveResponse.headers.get("cache-control"), "private, no-store");
      assert.equal((await liveResponse.clone().json()).hoomaScore, 62);
      const liveCard = await publicCard();
      const liveCardBody = await liveCard.json();
      assert.equal(liveCardBody.player.overallRating, 62);
      assert.equal(liveCardBody.scoreHasOutcomes, true);
      assert.equal(liveCardBody.goalsScored, 1);
      assert.deepEqual(liveCardBody.cardTotals, { yellowCards: 1, redCards: 0 });
      assert.equal(liveCardBody.player.hoomaScore, undefined);
      assert.equal(liveCardBody.timeline, undefined);
      assert.equal(liveCardBody.events, undefined);
      assert.deepEqual(
        await liveResponse
          .json()
          .then(({ goals, yellowCards, liveMatches, playedMatches, provisionalPlay }) => ({
            goals,
            yellowCards,
            liveMatches,
            playedMatches,
            provisionalPlay,
          })),
        { goals: 1, yellowCards: 1, liveMatches: 1, playedMatches: 0, provisionalPlay: true },
      );
      const unrelatedResponse = await privateRecords(outsider, `?userId=${participant.userId}`);
      assert.equal(unrelatedResponse.status, 200);
      assert.deepEqual(
        await unrelatedResponse.json().then(({ goals, yellowCards, trackedMatches }) => ({
          goals,
          yellowCards,
          trackedMatches,
        })),
        { goals: 0, yellowCards: 0, trackedMatches: 0 },
      );
      for (const invalid of [
        {
          kind: "CARD",
          side: "AWAY",
          playerUserId: organizer.userId,
          cardKind: "YELLOW",
          foulEventId: null,
        },
        {
          kind: "SUB",
          side: "HOME",
          playerUserId: organizer.userId,
          incomingUserId: outsider.userId,
        },
      ]) {
        assert.equal(
          (
            await call(general, "/events", {
              ...invalid,
              commandKey: randomUUID(),
              expectedRevision: named.revision,
            })
          ).status,
          422,
        );
      }
      const persisted = await read(general);
      assert.deepEqual(
        persisted.timeline.map(({ kind, side, playerUserId }) => [kind, side, playerUserId]),
        [
          ["CARD", "HOME", participant.userId],
          ["GOAL", "HOME", participant.userId],
          ["CARD", "AWAY", null],
          ["FOUL", "AWAY", null],
        ],
      );
      const interval = await read(general, "/period", {
        command: "END_FIRST_PERIOD",
        expectedRevision: persisted.revision,
      });
      await db.officiatingMatch.update({
        where: { playEventId: id },
        data: { halfTimeEndsAt: new Date(0) },
      });
      const secondHalf = await read(general, "/period", {
        command: "START_SECOND_HALF",
        expectedRevision: interval.revision,
      });
      const review = await read(general, "/period", {
        command: "FULL_TIME",
        expectedRevision: secondHalf.revision,
      });
      assert.equal(review.report?.status, "SUBMITTED");
      assert.ok(review.report.id);
      assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
      const corrected = await read(general, "/events", {
        kind: "GOAL",
        side: "HOME",
        playerUserId: organizer.userId,
        correctsEventId: named.timeline.find((entry) => entry.kind === "GOAL")!.id,
        commandKey: randomUUID(),
        expectedRevision: review.revision,
      });
      assert.equal((await (await privateRecords(participant)).json()).hoomaScore, 43);
      const correctedCard = await publicCard();
      const correctedCardBody = await correctedCard.json();
      assert.equal(correctedCardBody.player.overallRating, 43);
      assert.equal(correctedCardBody.goalsScored, 0);
      assert.equal((await (await privateRecords(organizer)).json()).hoomaScore, 75);
      const seal = {
        command: "SEAL_REPORT",
        expectedRevision: corrected.revision,
        reportId: review.report.id,
      };
      const dirtyRecordingId = randomUUID();
      await db.officiatingDeviceRecording.create({
        data: {
          id: dirtyRecordingId,
          official: { connect: { id: general.userId } },
          tokenDigest: randomUUID(),
          officiatingMatch: { connect: { playEventId: id } },
          clientClockAnchor: new Date(),
          serverClockAnchor: new Date(),
        },
      });
      assert.equal((await call(general, "/period", seal)).status, 409);
      assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
      assert.ok(review.reviewDeadlineAt);
      assert.equal(await expireRefereeBoards(db, new Date(review.reviewDeadlineAt)), 0);
      await db.officiatingDeviceRecording.update({
        where: { id: dirtyRecordingId },
        data: { state: "OVERRIDDEN" },
      });
      assert.equal((await call(general, "/period", seal)).status, 409);
      assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
      await db.officiatingDeviceRecording.delete({ where: { id: dirtyRecordingId } });
      for (const invalid of [
        { ...seal, reportId: randomUUID() },
        { ...seal, expectedRevision: corrected.revision - 1 },
      ]) {
        assert.equal((await call(general, "/period", invalid)).status, 409);
      }
      assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
      const eventPath = `/api/v1/events/${id}`;
      const ownerAction = (suffix: string) => request(organizer, suffix, {}, "POST", eventPath);
      assert.equal((await call(organizer, "/period", seal)).status, 403);
      const bookingId = randomUUID();
      await db.event.update({ where: { id }, data: { pitchBookingId: bookingId } });
      const pitchCancel = createPitchBookingEventCancelHandler(db);
      const release = {
        payload: { bookingId, cancelledAt: new Date().toISOString() },
      } as Parameters<typeof pitchCancel>[0];
      await pitchCancel(release);
      assert.equal((await db.event.findUniqueOrThrow({ where: { id } })).status, "PUBLISHED");

      // Force failure after the owner writes, so rollback must undo both the result and Event completion.
      await db.$executeRawUnsafe(`
        CREATE FUNCTION reject_play_seal_test() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test report confirmation rollback'; END; $$
      `);
      try {
        await db.$executeRawUnsafe(`
          CREATE TRIGGER reject_play_seal_test BEFORE UPDATE ON "OfficiatingReport"
          FOR EACH ROW WHEN (NEW.status = 'CONFIRMED') EXECUTE FUNCTION reject_play_seal_test()
        `);
        assert.equal((await call(general, "/period", seal)).status, 500);
        assert.equal(await db.playOfficialResult.count({ where: { eventId: id } }), 0);
        assert.equal((await db.event.findUniqueOrThrow({ where: { id } })).status, "PUBLISHED");
        assert.equal((await read(general)).report?.status, "SUBMITTED");
      } finally {
        await db.$executeRawUnsafe(
          'DROP TRIGGER IF EXISTS reject_play_seal_test ON "OfficiatingReport"',
        );
        await db.$executeRawUnsafe("DROP FUNCTION reject_play_seal_test()");
      }

      const [sealed, complete, cancel] = await Promise.all([
        read(general, "/period", seal),
        ownerAction("/complete"),
        ownerAction("/cancel"),
        pitchCancel(release),
      ]);
      assert.equal(complete.status, 409);
      assert.equal(cancel.status, 409);
      assert.equal(sealed.report?.status, "CONFIRMED");
      assert.equal(sealed.fixture.completed, true);
      const finalResponse = await privateRecords(participant);
      assert.equal(finalResponse.status, 200, await finalResponse.clone().text());
      assert.equal((await finalResponse.clone().json()).hoomaScore, 43);
      const publicProfile = await publicCard();
      assert.equal(publicProfile.status, 200);
      const publicBody = await publicProfile.json();
      assert.equal(publicBody.player.overallRating, 43);
      assert.equal(publicBody.goalsScored, 0);
      assert.deepEqual(publicBody.cardTotals, { yellowCards: 1, redCards: 0 });
      assert.equal(publicBody.hoomaScore, undefined);
      assert.equal(publicBody.player.hoomaScore, undefined);
      assert.equal(publicBody.timeline, undefined);
      assert.equal(publicBody.events, undefined);
      assert.deepEqual(Object.keys(publicBody.player).sort(), [
        "overallRating",
        "preferredPositions",
        "skillLevel",
      ]);

      assert.deepEqual(
        await finalResponse
          .json()
          .then(({ goals, yellowCards, liveMatches, playedMatches, provisionalPlay }) => ({
            goals,
            yellowCards,
            liveMatches,
            playedMatches,
            provisionalPlay,
          })),
        { goals: 0, yellowCards: 1, liveMatches: 0, playedMatches: 1, provisionalPlay: undefined },
      );
      assert.equal((await read(general, "/period", seal)).revision, sealed.revision);
      assert.equal((await read(general)).report?.status, "CONFIRMED");
      assert.equal(await db.eventRsvp.count({ where: { eventId: id, status: "ATTENDED" } }), 0);
      assert.equal(
        (await call(general, "/period", { ...seal, expectedRevision: sealed.revision })).status,
        409,
      );
      assert.equal(
        (
          await call(general, "/events", {
            kind: "FOUL",
            side: "AWAY",
            playerUserId: null,
            commandKey: randomUUID(),
            expectedRevision: sealed.revision,
          })
        ).status,
        404,
      );
      const managed = await request(organizer, "/manage", undefined, "GET", eventPath);
      assert.equal(managed.status, 200, await managed.clone().text());
      assert.deepEqual((await managed.json()).officialResult, { homeScore: 1, awayScore: 0 });
      assert.notEqual(
        (await request(outsider, "/manage", undefined, "GET", eventPath)).status,
        200,
      );

      const result = await db.playOfficialResult.findUniqueOrThrow({ where: { eventId: id } });
      assert.deepEqual(
        [result.homeScore, result.awayScore, result.reportId],
        [1, 0, review.report.id],
      );
      assert.ok(
        Array.isArray(result.facts) &&
          result.facts.some(
            (fact) =>
              fact &&
              typeof fact === "object" &&
              !Array.isArray(fact) &&
              fact.userId === participant.userId &&
              fact.goals === 0 &&
              fact.yellowCards === 1,
          ),
      );
    });
  }
  await t.test(
    "organizer credit requires nine other attended players in a completed 5v5",
    async () => {
      const response = await create(manager, "Organizer threshold");
      assert.equal(response.status, 201, await response.clone().text());
      const { id } = (await response.json()) as { id: string };
      const others = [organizer, coach, player, general, outsider, ...extraPlayers.slice(0, 4)];
      await db.eventRsvp.createMany({
        data: others.map(({ userId }, index) => ({
          eventId: id,
          userId,
          status: index === 8 ? "CONFIRMED" : "ATTENDED",
        })),
      });
      const score = async () => {
        const result = await request(
          manager,
          "",
          undefined,
          "GET",
          "/api/v1/officiating/records/me",
        );
        assert.equal(result.status, 200);
        return (await result.json()).hoomaScore;
      };
      assert.equal(await score(), 50);
      const completed = await request(manager, "/complete", {}, "POST", `/api/v1/events/${id}`);
      assert.equal(completed.status, 200, await completed.clone().text());
      assert.equal(await score(), 50);
      await db.eventRsvp.update({
        where: { eventId_userId: { eventId: id, userId: others[8]!.userId } },
        data: { status: "ATTENDED" },
      });
      assert.equal(await score(), 78);
      const ownerRsvp = { eventId_userId: { eventId: id, userId: manager.userId } };
      assert.equal(
        (await db.eventRsvp.findUniqueOrThrow({ where: ownerRsvp })).status,
        "CONFIRMED",
      );
      await db.eventRsvp.update({ where: ownerRsvp, data: { status: "ATTENDED" } });
      assert.equal(await score(), 78);
    },
  );
  await t.test(
    "adopted Teams and Tournament facts feed one private and public HOOMA Score",
    async (st) => {
      const scorePlayer = await session("score_player");
      const unrelatedViewer = await session("score_viewer");
      await db.user.update({
        where: { id: scorePlayer.userId },
        data: { identities: ["PLAYER"] },
      });
      await db.playerProfile.create({
        data: {
          userId: scorePlayer.userId,
          skillLevel: "MIXED",
          preferredPositions: [],
          overallRating: 77,
        },
      });
      const suffix = randomUUID().slice(0, 8);
      const home = await db.team.create({
        data: {
          slug: `score-home-${suffix}`,
          name: "Score Home",
          createdByUserId: organizer.userId,
        },
      });
      const away = await db.team.create({
        data: { slug: `score-away-${suffix}`, name: "Score Away", createdByUserId: coach.userId },
      });
      const challenge = await db.teamChallenge.create({
        data: {
          challengerTeamId: home.id,
          challengedTeamId: away.id,
          createdByUserId: organizer.userId,
          format: "FIVE_V_FIVE",
          status: "ACCEPTED",
        },
      });
      const game = await db.teamGame.create({
        data: {
          challengeId: challenge.id,
          format: "FIVE_V_FIVE",
          homeTeamId: home.id,
          awayTeamId: away.id,
          status: "CONFIRMED",
          scheduledAt: new Date(Date.now() - 60_000),
        },
      });
      const tournament = await db.tournament.create({
        data: {
          organizerUserId: organizer.userId,
          name: `Score Tournament ${suffix}`,
          format: "FIVE_V_FIVE",
          competition: "LEAGUE",
          maxTeams: 2,
          timezone: "UTC",
          status: "IN_PROGRESS",
          entries: {
            create: [
              { teamId: home.id, registeredByUserId: organizer.userId, status: "ACCEPTED" },
              { teamId: away.id, registeredByUserId: coach.userId, status: "ACCEPTED" },
            ],
          },
        },
        include: { entries: true },
      });
      const tournamentMatch = await db.tournamentMatch.create({
        data: {
          tournamentId: tournament.id,
          round: 1,
          position: 1,
          homeEntryId: tournament.entries[0]!.id,
          awayEntryId: tournament.entries[1]!.id,
        },
      });
      st.after(async () => {
        await db.playerProfile.deleteMany({ where: { userId: scorePlayer.userId } });
        await db.tournament.delete({ where: { id: tournament.id } });
        await db.teamGameOfficialResult.deleteMany({ where: { gameId: game.id } });
        await db.teamGame.delete({ where: { id: game.id } });
        await db.teamChallenge.delete({ where: { id: challenge.id } });
        await db.team.deleteMany({ where: { id: { in: [home.id, away.id] } } });
      });
      await db.teamGameParticipant.create({
        data: {
          gameId: game.id,
          teamId: home.id,
          side: "HOME",
          userId: scorePlayer.userId,
          source: "TEAM_PLAYER",
          selectedByUserId: organizer.userId,
        },
      });
      const privateScore = async () => {
        const result = await request(
          scorePlayer,
          "",
          undefined,
          "GET",
          "/api/v1/officiating/records/me",
        );
        assert.equal(result.status, 200, await result.clone().text());
        return (await result.json()).hoomaScore as number;
      };
      const publicScore = async () => {
        const result = await request(
          unrelatedViewer,
          "",
          undefined,
          "GET",
          `/api/public/v1/profiles/${scorePlayer.username}`,
        );
        assert.equal(result.status, 200, await result.clone().text());
        const body = await result.json();
        assert.equal(body.player.hoomaScore, undefined);
        assert.equal(body.timeline, undefined);
        assert.equal(body.events, undefined);
        return body.player.overallRating as number;
      };
      assert.equal(await privateScore(), 50);
      assert.equal(await publicScore(), 50);
      const writer = new PrismaTeamGameOfficialResultWriter(db);
      await writer.record({
        gameId: game.id,
        homeScore: 1,
        awayScore: 0,
        reportRef: `score-team-report-${suffix}`,
        recordedByUserId: coach.userId,
        facts: [
          {
            userId: scorePlayer.userId,
            role: "PLAYER",
            side: "HOME",
            appearance: true,
            goals: 1,
            yellowCards: 0,
            redCards: 0,
            fouls: 0,
          },
        ],
      });
      await db.teamGameOfficialResult.create({
        data: {
          gameId: game.id,
          revision: 2,
          reportRef: `score-team-correction-${suffix}`,
          homeScore: 1,
          awayScore: 0,
          recordedByUserId: coach.userId,
          facts: {
            create: {
              userId: scorePlayer.userId,
              role: "PLAYER",
              side: "HOME",
              appearance: true,
              goals: 1,
              assists: 0,
              playingSeconds: null,
              yellowCards: 0,
              redCards: 0,
              fouls: 0,
            },
          },
        },
      });
      assert.equal(await privateScore(), 75);
      assert.equal(await publicScore(), 75);
      assert.equal(await privateScore(), 75);
      assert.equal(await publicScore(), 75);
      await db.tournamentConfirmedFact.create({
        data: {
          tournamentMatchId: tournamentMatch.id,
          userId: scorePlayer.userId,
          role: "PLAYER",
          appearance: true,
          goals: 1,
          assists: 0,
          yellowCards: 0,
          redCards: 0,
          fouls: 0,
        },
      });
      assert.equal(await privateScore(), 75);
      assert.equal(await publicScore(), 75);
      await db.tournamentMatch.update({
        where: { id: tournamentMatch.id },
        data: {
          homeScore: 1,
          awayScore: 0,
          winnerEntryId: tournament.entries[0]!.id,
          completedAt: new Date(),
        },
      });
      await db.tournamentMatchResultRevision.create({
        data: {
          matchId: tournamentMatch.id,
          revision: 1,
          source: "OFFICIAL",
          officialReportRef: `score-tournament-report-${suffix}`,
          homeScore: 1,
          awayScore: 0,
          recordedByUserId: coach.userId,
        },
      });
      assert.equal(await privateScore(), 83);
      assert.equal(await publicScore(), 83);
      assert.equal(await privateScore(), 83);
      assert.equal(await publicScore(), 83);
    },
  );
  await t.test("historical and new coach cards count publicly until voided", async (st) => {
    const subject = await session("coach_card_player");
    await db.user.update({ where: { id: subject.userId }, data: { identities: ["PLAYER"] } });
    await db.playerProfile.create({
      data: { userId: subject.userId, skillLevel: "MIXED", preferredPositions: [] },
    });
    const team = await db.team.create({
      data: {
        slug: `coach-card-proof-${suffix}`,
        name: "Card proof",
        createdByUserId: coach.userId,
      },
    });
    st.after(async () => {
      await db.team.delete({ where: { id: team.id } });
      await db.playerProfile.delete({ where: { userId: subject.userId } });
    });
    await db.teamPlayer.create({
      data: { teamId: team.id, userId: subject.userId, positions: [] },
    });
    await db.teamResponsibilityAssignment.createMany({
      data: [
        { teamId: team.id, userId: coach.userId, role: "COACH" },
        { teamId: team.id, userId: subject.userId, role: "ASSISTANT" },
      ],
    });
    async function assertScores(score: number, yellowCards: number, redCards: number) {
      const own = await request(subject, "", undefined, "GET", "/api/v1/officiating/records/me");
      assert.equal(own.status, 200, await own.clone().text());
      const ownRecords = await own.json();
      assert.equal(ownRecords.hoomaScore, score);
      assert.equal(ownRecords.scoreHasOutcomes, yellowCards + redCards > 0);
      const visible = await request(
        outsider,
        "",
        undefined,
        "GET",
        `/api/public/v1/profiles/${subject.username}`,
      );
      assert.equal(visible.status, 200, await visible.clone().text());
      const payload = await visible.json();
      assert.equal(payload.player.overallRating, score);
      assert.equal(payload.scoreHasOutcomes, yellowCards + redCards > 0);
      assert.equal(payload.goalsScored, null);
      assert.deepEqual(payload.cardTotals, { yellowCards, redCards });
      for (const restricted of [
        "private-redaction-proof",
        "issuedByUserId",
        "voidReason",
        "consumedByRedId",
      ]) {
        assert.ok(!JSON.stringify(payload).includes(restricted), restricted);
      }
    }
    await assertScores(50, 0, 0);
    const history = await db.teamDisciplineCard.create({
      data: {
        teamId: team.id,
        userId: subject.userId,
        kind: "YELLOW",
        issuedByUserId: coach.userId,
        createdAt: new Date("2025-01-01T12:00:00Z"),
        reason: "private-redaction-proof old card",
      },
    });
    await assertScores(43, 1, 0);
    const issueUrl = `/api/v1/teams/${team.id}/players/${subject.userId}/yellow-cards`;
    const denied = await request(outsider, "", { reason: "must not issue" }, "POST", issueUrl);
    assert.ok([403, 404].includes(denied.status), await denied.clone().text());
    assert.equal(await db.teamDisciplineCard.count({ where: { teamId: team.id } }), 1);
    const issued = await request(
      coach,
      "",
      { reason: "private-redaction-proof new card" },
      "POST",
      issueUrl,
    );
    assert.equal(issued.status, 201, await issued.clone().text());
    const pair = (await issued.json()) as { yellow: { id: string }; red: { id: string } | null };
    assert.ok(pair.red);
    await assertScores(33, 2, 1);
    await assertScores(33, 2, 1);
    const voidCard = (id: string) =>
      request(
        coach,
        "",
        { reason: "private-redaction-proof correction" },
        "POST",
        `/api/v1/teams/${team.id}/discipline/${id}/void`,
      );
    const corrected = await voidCard(pair.yellow.id);
    assert.equal(corrected.status, 200, await corrected.clone().text());
    await assertScores(43, 1, 0);
    const voided = await voidCard(history.id);
    assert.equal(voided.status, 200, await voided.clone().text());
    await assertScores(50, 0, 0);
  });
});
