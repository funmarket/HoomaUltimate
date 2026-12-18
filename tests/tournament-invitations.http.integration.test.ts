import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { loadApiConfig } from "@hooma/config";
import {
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
  notificationInboxClientView,
  userNotificationPageSchema,
} from "@hooma/contracts/notifications";
import {
  tournamentDetailSchema,
  tournamentDrawPreviewViewSchema,
  tournamentEntrySchema,
} from "@hooma/contracts/tournaments";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { createTeamActivityNotificationHandler } from "../apps/worker/src/notifications/team-activity-notification.js";
import { createTournamentInvitationNotificationHandler } from "../apps/worker/src/notifications/tournament-invitation-notification.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

async function harness(t: TestContext) {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const previous = process.env.OFFICIATING_CONFIRMATION_ENABLED;
  process.env.OFFICIATING_CONFIRMATION_ENABLED = "true";
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const suffix = randomUUID().slice(0, 8);
  const teams: string[] = [];
  let teamSequence = 0;
  const competitions: string[] = [];
  const challenges: string[] = [];
  const people: string[] = [];
  t.after(async () => {
    if (previous === undefined) delete process.env.OFFICIATING_CONFIRMATION_ENABLED;
    else process.env.OFFICIATING_CONFIRMATION_ENABLED = previous;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    const entries = await db.tournamentEntry.findMany({
      where: { tournamentId: { in: competitions } },
      select: { id: true },
    });
    await db.$transaction([
      db.userNotification.deleteMany({ where: { recipientUserId: { in: people } } }),
      db.outboxEvent.deleteMany({
        where: { aggregateId: { in: [...entries.map(({ id }) => id), ...challenges] } },
      }),
      db.tournamentMatch.deleteMany({ where: { tournamentId: { in: competitions } } }),
      db.tournament.deleteMany({ where: { id: { in: competitions } } }),
      db.teamGame.deleteMany({ where: { challengeId: { in: challenges } } }),
      db.teamChallenge.deleteMany({ where: { id: { in: challenges } } }),
      db.team.deleteMany({ where: { id: { in: teams } } }),
      db.user.deleteMany({ where: { id: { in: people } } }),
    ]);
  });

  async function session(role: string) {
    const username = `slice2_${role}_${suffix}`;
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
    people.push(userId);
    return { userId, cookie };
  }
  async function team(manager: { userId: string }, label: string, ready = false) {
    const row = await db.team.create({
      data: {
        name: label,
        slug: `slice2-${suffix}-${++teamSequence}`,
        createdByUserId: manager.userId,
      },
    });
    teams.push(row.id);
    await db.teamResponsibilityAssignment.create({
      data: { teamId: row.id, userId: manager.userId, role: "COACH" },
    });
    if (ready) {
      const playerIds = await makeTeamMatchReady(db, row.id, manager.userId);
      const players = await db.teamPlayer.findMany({
        where: { id: { in: playerIds } },
        select: { userId: true },
      });
      people.push(...players.map(({ userId }) => userId));
    }
    return row.id;
  }
  async function raw(
    user: { cookie: string },
    path: string,
    body?: object,
    method = body === undefined ? "GET" : "POST",
  ) {
    return fetch(`${origin}/api/v1${path}`, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: user.cookie,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async function call(user: { cookie: string }, path: string, body?: object, status = 200) {
    const response = await raw(user, path, body);
    assert.equal(response.status, status, `${path}: ${await response.clone().text()}`);
    return response.json();
  }
  async function inbox(user: { cookie: string }, view = notificationInboxClientView) {
    return userNotificationPageSchema.parse(await call(user, `/notifications?view=${view}`)).items;
  }
  return { session, team, raw, call, inbox, competitions, challenges };
}

test("Tournament invitations are manager-only, versioned, capacity-checked and excluded from the draw until accepted", async (t) => {
  const h = await harness(t);
  const [organizer, manager, other, player] = await Promise.all([
    h.session("organizer"),
    h.session("manager"),
    h.session("other"),
    h.session("player"),
  ]);
  const [one, two, three, decline] = await Promise.all([
    h.team(manager, "First Team"),
    h.team(manager, "Second Team"),
    h.team(other, "Third Team"),
    h.team(other, "Declining Team"),
  ]);
  await db.teamPlayer.create({ data: { teamId: one, userId: player.userId } });
  const archived = await h.team(manager, "Archived Team");
  await db.team.update({ where: { id: archived }, data: { status: "ARCHIVED" } });
  const { id } = (await h.call(
    organizer,
    "/tournaments",
    {
      name: "Invite Test Cup",
      maxTeams: 2,
      timezone: "UTC",
      format: "FIVE_V_FIVE",
    },
    201,
  )) as { id: string };
  h.competitions.push(id);
  const path = `/tournaments/${id}`;
  const invite = async (teamId: string) =>
    tournamentEntrySchema.parse(await h.call(organizer, `${path}/invitations`, { teamId }, 201));
  const view = async (user: { cookie: string }) =>
    tournamentDetailSchema.parse(await h.call(user, path));
  const endpoint = (entry: string) => `${path}/entries/${entry}/invitation-response`;
  const deliver = createTournamentInvitationNotificationHandler(db);
  const events = (entryId: string) =>
    db.outboxEvent.findMany({
      where: { topic: TOURNAMENT_INVITATION_NOTIFICATION_TOPIC, aggregateId: entryId },
    });
  await h.call(other, `${path}/invitations`, { teamId: one }, 403);
  await h.call(organizer, `${path}/invitations`, { teamId: archived }, 404);

  // A self-registration remains organizer-decided and cannot be overwritten by an invitation.
  const ownRequest = tournamentEntrySchema.parse(
    await h.call(other, `${path}/entries`, { teamId: decline }, 201),
  );
  assert.equal(ownRequest.status, "PENDING");
  await h.call(organizer, `${path}/invitations`, { teamId: decline }, 409);
  await h.call(other, `${path}/entries/${ownRequest.id}/withdraw`, {});
  const declined = await invite(decline);
  assert.equal(declined.id, ownRequest.id);

  const [first, second, third] = await Promise.all([invite(one), invite(two), invite(three)]);
  assert.equal(first.status, "INVITED");
  assert.equal((await view(organizer)).acceptedTeams, 0);
  assert.deepEqual((await view(player)).entries, []);
  assert.deepEqual(
    (await view(manager)).entries.map(({ id }) => id).sort(),
    [first.id, second.id].sort(),
  );
  await h.call(organizer, `${path}/invitations`, { teamId: one }, 409);
  await h.call(manager, `${path}/entries`, { teamId: one }, 409);
  const accept = { decision: "ACCEPTED", expectedRevision: 1 } as const;
  await h.call(organizer, `${path}/entries/${first.id}/decision`, { decision: "ACCEPTED" }, 409);
  for (const unauthorized of [organizer, player, other])
    await h.call(unauthorized, endpoint(first.id), accept, 403);
  await h.call(manager, endpoint(first.id), { ...accept, expectedRevision: 0 }, 409);
  assert.equal(
    (await view(manager)).entries.find((entry) => entry.id === first.id)?.invitationRevision,
    1,
  );

  const invites = await events(first.id);
  assert.equal(invites.length, 1);
  await deliver(invites[0]!);
  await deliver({ ...invites[0]!, id: "simulated-duplicate-delivery" });
  const inviteNotice = (await h.inbox(manager)).filter(
    (item) => item.type === "TOURNAMENT_TEAM_INVITED",
  );
  assert.equal(inviteNotice.length, 1);
  assert.equal(inviteNotice[0]?.actionHref, `${path}?entry=${first.id}`);
  assert.equal((await h.inbox(manager, "14")).length, 0);
  assert.equal((await h.inbox(player)).length, 0);
  assert.equal((await h.inbox(other)).length, 0);

  await h.call(manager, endpoint(first.id), accept);
  await h.call(manager, endpoint(first.id), accept, 409);
  await h.call(organizer, `${path}/invitations`, { teamId: one }, 409);
  const declinedRevision = (await view(other)).entries.find(
    (entry) => entry.id === declined.id,
  )?.invitationRevision;
  assert.ok(declinedRevision !== undefined && declinedRevision > 1);
  assert.equal(
    tournamentEntrySchema.parse(
      await h.call(other, endpoint(declined.id), {
        decision: "REJECTED",
        expectedRevision: declinedRevision,
      }),
    ).status,
    "REJECTED",
  );
  for (const entry of [first, declined]) {
    for (const event of await events(entry.id)) {
      await deliver(event);
      await deliver(event);
    }
  }
  const outcomes = (await h.inbox(organizer)).filter((notice) =>
    notice.type.startsWith("TOURNAMENT_TEAM_INVITE_"),
  );
  assert.deepEqual(outcomes.map((notice) => notice.type).sort(), [
    "TOURNAMENT_TEAM_INVITE_ACCEPTED",
    "TOURNAMENT_TEAM_INVITE_DECLINED",
  ]);
  assert.ok(outcomes.some((notice) => notice.actionHref === `${path}?entry=${declined.id}`));

  const raced = await Promise.all([
    h.raw(manager, endpoint(second.id), accept),
    h.raw(other, endpoint(third.id), accept),
  ]);
  assert.deepEqual(raced.map((response) => response.status).sort(), [200, 409]);
  const capacity = raced.find((response) => response.status === 409)!;
  assert.equal((await capacity.json()).error.code, "TOURNAMENT_FULL");
  const acceptedRacer = raced[0]!.status === 200 ? second : third;
  const pendingRacer = acceptedRacer.id === second.id ? third : second;
  const pendingManager = pendingRacer.id === second.id ? manager : other;
  const preview = tournamentDrawPreviewViewSchema.parse(
    await h.call(organizer, `${path}/draw-preview`, {}),
  );
  const readback = await view(organizer);
  assert.equal(readback.acceptedTeams, 2);
  assert.equal(readback.entries.find((entry) => entry.id === pendingRacer.id)?.status, "INVITED");
  assert.equal(JSON.stringify(preview).includes(pendingRacer.id), false);
  const started = tournamentDetailSchema.parse(await h.call(organizer, `${path}/start`, {}));
  assert.equal(started.matches.length, 1);
  assert.deepEqual(
    [started.matches[0]?.homeEntryId, started.matches[0]?.awayEntryId].sort(),
    [first.id, acceptedRacer.id].sort(),
  );
  await h.call(organizer, `${path}/invitations`, { teamId: archived }, 409);
  await h.call(pendingManager, endpoint(pendingRacer.id), accept, 409);
  assert.equal(
    (await view(pendingManager)).entries.find((entry) => entry.id === pendingRacer.id)
      ?.invitationRevision,
    undefined,
  );
});

test("Two Team managers receive and accept a Challenge, then reload the same canonical officiating-ready Game", async (t) => {
  const h = await harness(t);
  const [challenger, opponent] = await Promise.all([
    h.session("challenger"),
    h.session("opponent"),
  ]);
  const [ownTeam, targetTeam] = await Promise.all([
    h.team(challenger, "Challenge Home", true),
    h.team(opponent, "Challenge Away", true),
  ]);
  const challenge = (await h.call(
    challenger,
    "/teams/challenges",
    {
      challengerTeamId: ownTeam,
      challengedTeamId: targetTeam,
      format: "FIVE_V_FIVE",
      proposedAt: new Date(Date.now() + 86_400_000).toISOString(),
      proposedEndsAt: new Date(Date.now() + 90_000_000).toISOString(),
    },
    201,
  )) as { id: string };
  h.challenges.push(challenge.id);
  const path = `/teams/challenges/${challenge.id}`;
  const delivery = createTeamActivityNotificationHandler(db);
  const deliver = async () => {
    for (const event of await db.outboxEvent.findMany({
      where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: challenge.id },
    })) {
      await delivery(event);
      await delivery(event);
    }
  };
  await deliver();
  const incoming = (await h.inbox(opponent)).filter(
    (notice) => notice.type === "TEAM_CHALLENGE_RECEIVED",
  );
  assert.equal(incoming.length, 1);
  assert.equal(incoming[0]?.actionHref, path);
  assert.equal((await h.call(opponent, path)).canRespond, true);
  assert.equal((await h.call(challenger, path)).canRespond, false);
  await h.call(challenger, `${path}/accept`, {}, 403);
  await h.call(opponent, `${path}/accept`, {});
  await h.call(opponent, `${path}/accept`, {});
  await deliver();
  assert.equal(
    (await h.inbox(challenger)).filter((notice) => notice.type === "TEAM_CHALLENGE_ACCEPTED")
      .length,
    1,
  );
  const [a, b] = await Promise.all([h.call(challenger, path), h.call(opponent, path)]);
  assert.equal(a.status, "ACCEPTED");
  assert.equal(b.canRespond, false);
  assert.equal(a.game?.id, b.game?.id);
  assert.equal(a.game?.status, "CONFIRMED");
  assert.equal(await db.teamGame.count({ where: { challengeId: challenge.id } }), 1);
  for (const account of [challenger, opponent]) {
    const setup = await h.call(account, `/teams/games/${a.game!.id}/referee/setup`);
    assert.equal(setup.status, "SETUP");
    assert.equal(setup.canStartSetup, true);
  }
});

test("A multi-team player can freeze in separate tournament matches but not on both sides of one match", async (t) => {
  const h = await harness(t);
  const [organizer, managerA, managerB, shared, replacement] = await Promise.all([
    h.session("lineupowner"),
    h.session("lineupcoacha"),
    h.session("lineupcoachb"),
    h.session("lineupshared"),
    h.session("lineupreserve"),
  ]);
  const [teamA, teamB, teamC] = await Promise.all([
    h.team(managerA, "Lineup A"),
    h.team(managerB, "Lineup B"),
    h.team(organizer, "Lineup C"),
  ]);
  await db.teamPlayer.createMany({
    data: [
      { teamId: teamA, userId: shared.userId },
      { teamId: teamB, userId: shared.userId },
      { teamId: teamB, userId: replacement.userId },
    ],
  });
  const tournament = await db.tournament.create({
    data: {
      organizerUserId: organizer.userId,
      name: "Multi-team street cup",
      maxTeams: 4,
      format: "FIVE_V_FIVE",
      competition: "LEAGUE",
      status: "IN_PROGRESS",
      timezone: "UTC",
    },
  });
  h.competitions.push(tournament.id);
  const [entryA, entryB, entryC] = await Promise.all(
    [teamA, teamB, teamC].map((teamId) =>
      db.tournamentEntry.create({
        data: {
          tournamentId: tournament.id,
          teamId,
          registeredByUserId: organizer.userId,
          status: "ACCEPTED",
        },
      }),
    ),
  );
  assert.ok(entryA && entryB && entryC);
  const [first, second] = await Promise.all(
    [
      { homeEntryId: entryA.id, awayEntryId: entryB.id, round: 1 },
      { homeEntryId: entryB.id, awayEntryId: entryC.id, round: 2 },
    ].map((slot) =>
      db.tournamentMatch.create({
        data: { tournamentId: tournament.id, position: 1, ...slot },
      }),
    ),
  );
  assert.ok(first && second);
  const lineupPath = (matchId: string, entryId: string) =>
    `/tournaments/${tournament.id}/matches/${matchId}/lineup/${entryId}`;
  const firstA = lineupPath(first.id, entryA.id);
  const firstB = lineupPath(first.id, entryB.id);
  const secondB = lineupPath(second.id, entryB.id);
  const sharedStarter = { starterUserIds: [shared.userId], benchUserIds: [] };
  const sharedOnBench = { starterUserIds: [replacement.userId], benchUserIds: [shared.userId] };
  const freeze = (actor: { cookie: string }, path: string, draft: object) =>
    h.raw(actor, path, draft, "PUT");

  const inactiveDraft = { ...sharedStarter, benchUserIds: [replacement.userId] };
  const unauthorized = await freeze(shared, firstA, inactiveDraft);
  assert.equal(unauthorized.status, 403, await unauthorized.clone().text());
  assert.equal((await unauthorized.json()).error.details, undefined);
  const invalidMember = await freeze(managerA, firstA, inactiveDraft);
  assert.equal(invalidMember.status, 400, await invalidMember.clone().text());
  assert.deepEqual((await invalidMember.json()).error, {
    code: "TOURNAMENT_LINEUP_INVALID",
    message: "Every lineup player must be an active member of this Team",
    details: { ineligiblePlayerIds: [replacement.userId] },
  });
  assert.equal(await h.call(managerA, firstA), null);
  const badDraft = await freeze(managerA, firstA, {
    ...sharedStarter,
    benchUserIds: [shared.userId],
  });
  assert.equal(badDraft.status, 400, await badDraft.clone().text());
  const savedA = await freeze(managerA, firstA, sharedStarter);
  assert.equal(savedA.status, 204, await savedA.clone().text());

  const conflict = await freeze(managerB, firstB, sharedOnBench);
  assert.equal(conflict.status, 409, await conflict.clone().text());
  assert.deepEqual((await conflict.json()).error, {
    code: "TOURNAMENT_LINEUP_OPPOSING_SIDE",
    message:
      "A player can only appear on one side in this match. Remove any player already in the opposing lineup from your starters or bench.",
    details: { conflictingPlayerIds: [shared.userId] },
  });
  assert.equal(
    await h.call(managerB, firstB),
    null,
    "an invalid draft must not freeze partial rows",
  );
  assert.deepEqual(await h.call(managerA, firstA), sharedStarter);

  const retry = await freeze(managerB, firstB, { ...sharedOnBench, benchUserIds: [] });
  assert.equal(retry.status, 204, await retry.clone().text());
  const savedB = await freeze(managerB, secondB, sharedStarter);
  assert.equal(savedB.status, 204, await savedB.clone().text());
  assert.deepEqual(await h.call(managerB, secondB), sharedStarter);

  const frozen = await freeze(managerB, secondB, sharedOnBench);
  assert.equal(frozen.status, 409, await frozen.clone().text());
  assert.equal((await frozen.json()).error.code, "TOURNAMENT_LINEUP_FROZEN");
  assert.deepEqual(await h.call(managerB, secondB), sharedStarter);

  await db.tournamentMatch.update({
    where: { id: second.id },
    data: { completedAt: new Date() },
  });
  const locked = await freeze(managerB, secondB, sharedOnBench);
  assert.equal(locked.status, 409, await locked.clone().text());
  assert.equal((await locked.json()).error.code, "TOURNAMENT_LINEUP_LOCKED");
  assert.deepEqual(await h.call(managerB, secondB), sharedStarter);
});
