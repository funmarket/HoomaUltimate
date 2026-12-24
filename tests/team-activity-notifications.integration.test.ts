import assert from "node:assert/strict";
import test from "node:test";
import {
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  notificationActionHref,
  notificationTypesForView,
  userNotificationItemSchema,
} from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamDisciplineRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-discipline.repository.js";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { createTeamActivityNotificationHandler } from "../apps/worker/src/notifications/team-activity-notification.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();
test("Team activity intents deliver once to current managers and removed members without self-notices or truncated audiences", async () => {
  const [actor, manager, assistant, removed, unrelated] = await Promise.all(
    Array.from({ length: 5 }, () => db.user.create({ data: {} })),
  );
  const community = await db.community.create({
    data: { name: "Managers", slug: `notice-${actor!.id}`, createdByUserId: actor!.id },
  });
  const home = await db.team.create({
    data: { name: "Home", slug: `home-${actor!.id}`, createdByUserId: actor!.id },
  });
  const away = await db.team.create({
    data: {
      name: "Away",
      slug: `away-${actor!.id}`,
      createdByUserId: manager!.id,
      communityId: community.id,
    },
  });
  await db.teamResponsibilityAssignment.createMany({
    data: [
      { teamId: home.id, userId: actor!.id, role: "COACH" },
      { teamId: home.id, userId: manager!.id, role: "COACH" },
      { teamId: away.id, userId: actor!.id, role: "COACH" },
      { teamId: away.id, userId: manager!.id, role: "COACH" },
      { teamId: away.id, userId: assistant!.id, role: "ASSISTANT" },
    ],
  });
  const grant = await db.teamCapabilityGrant.create({
    data: {
      teamId: away.id,
      userId: assistant!.id,
      capability: "RESPOND_TO_CHALLENGE",
      grantedBy: manager!.id,
    },
  });
  // Community coaches are also legitimate capability holders. A full second page must be delivered.
  const coaches = await Promise.all(
    Array.from({ length: 201 }, () => db.user.create({ data: {} })),
  );
  await db.communityMembership.createMany({
    data: coaches.map((user) => ({ communityId: community.id, userId: user.id, role: "COACH" })),
  });
  const repo = new PrismaTeamRepository(db);
  const input = {
    challengerTeamId: home.id,
    challengedTeamId: away.id,
    format: "FIVE_V_FIVE" as const,
  };
  const challenge = await repo.createChallenge(actor!.id, input);
  const handler = createTeamActivityNotificationHandler(db);
  const events = () =>
    db.outboxEvent.findMany({
      where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: challenge.id },
    });
  const deliver = async () => {
    for (const event of await events()) await handler(event);
  };
  const notices = () => db.userNotification.findMany({ where: { contextId: challenge.id } });
  await deliver();
  await deliver();
  assert.equal((await notices()).length, 203);
  assert.ok(
    (await notices()).every(
      (row) => row.recipientUserId !== actor!.id && row.recipientUserId !== unrelated!.id,
    ),
  );
  const notice = (await notices())[0]!;
  await db.userNotification.update({ where: { id: notice.id }, data: { readAt: new Date() } });
  await deliver();
  assert.ok((await db.userNotification.findUniqueOrThrow({ where: { id: notice.id } })).readAt);
  await assert.rejects(() => repo.createChallenge(actor!.id, input));
  assert.equal((await events()).length, 1);
  // Acceptance writes one intent even when retried, preserving the original actor.
  await makeTeamMatchReady(db, home.id, actor!.id);
  await makeTeamMatchReady(db, away.id, manager!.id);
  const acceptance = new PrismaTeamChallengeAcceptanceRepository(db);
  await acceptance.accept(challenge.id, actor!.id);
  await acceptance.accept(challenge.id, actor!.id);
  assert.equal(
    (await events()).filter(
      (event) => (event.payload as { type: string }).type === "TEAM_CHALLENGE_ACCEPTED",
    ).length,
    1,
  );
  await deliver();
  assert.equal(
    await db.userNotification.count({
      where: {
        contextId: challenge.id,
        type: "TEAM_CHALLENGE_ACCEPTED",
        recipientUserId: manager!.id,
      },
    }),
    1,
  );
  // A grant revoked before delivery is never used by a later intent.
  await db.teamCapabilityGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date() } });
  const second = await repo.createChallenge(actor!.id, input);
  const secondEvent = await db.outboxEvent.findFirstOrThrow({
    where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: second.id },
  });
  await handler(secondEvent);
  assert.equal(
    await db.userNotification.count({
      where: { contextId: second.id, recipientUserId: assistant!.id },
    }),
    0,
  );
  await repo.declineChallenge(second.id, manager!.id);
  const declined = await db.outboxEvent.findFirstOrThrow({
    where: {
      topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC,
      aggregateId: second.id,
      payload: { path: ["type"], equals: "TEAM_CHALLENGE_DECLINED" },
    },
  });
  await handler(declined);
  assert.equal(
    await db.userNotification.count({
      where: { contextId: second.id, type: "TEAM_CHALLENGE_DECLINED", recipientUserId: actor!.id },
    }),
    1,
  );
  await db.teamPlayer.create({ data: { teamId: home.id, userId: removed!.id } });
  assert.equal(await repo.removePlayer(home.id, removed!.id, actor!.id), 1);
  assert.equal(await repo.removePlayer(home.id, removed!.id, actor!.id), 0);
  const removal = await db.outboxEvent.findFirstOrThrow({
    where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: home.id },
  });
  await handler(removal);
  await handler(removal);
  assert.equal(
    await db.userNotification.count({
      where: { recipientUserId: removed!.id, type: "TEAM_MEMBERSHIP_REMOVED" },
    }),
    1,
  );
  await db.userNotification.deleteMany({ where: { recipientUserId: removed!.id } });
  await db.teamPlayer.update({
    where: { teamId_userId: { teamId: home.id, userId: removed!.id } },
    data: { active: true, leftAt: null },
  });
  await handler(removal);
  assert.equal(await db.userNotification.count({ where: { recipientUserId: removed!.id } }), 0);
  assert.equal(notificationActionHref("TEAM_MEMBERSHIP_REMOVED", "TEAM", home.id), "/teams");
  assert.equal(
    notificationActionHref("TEAM_CHALLENGE_RECEIVED", "TEAM", challenge.id),
    `/teams/challenges/${challenge.id}`,
  );
  assert.ok(
    userNotificationItemSchema.safeParse({
      id: "removal",
      type: "TEAM_MEMBERSHIP_REMOVED",
      contextType: "TEAM",
      actionHref: "/teams",
      createdAt: new Date().toISOString(),
      readAt: null,
    }).success,
  );
  assert.ok(!notificationTypesForView("7").includes("TEAM_CHALLENGE_RECEIVED"));
  assert.ok(notificationTypesForView("8").includes("TEAM_CHALLENGE_RECEIVED"));
});

test("Roster and Assistant changes notify only the affected person, only while the change still holds", async () => {
  const [coach, player, assistant] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const team = await db.team.create({
    data: { name: "Roster", slug: `roster-${coach!.id}`, createdByUserId: coach!.id },
  });
  await db.teamResponsibilityAssignment.create({
    data: { teamId: team.id, userId: coach!.id, role: "COACH" },
  });
  const repo = new PrismaTeamRepository(db);
  const handler = createTeamActivityNotificationHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: team.id },
      orderBy: { createdAt: "asc" },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
  };
  const noticesFor = (userId: string, type: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: type as "TEAM_PLAYER_ADDED", contextId: team.id },
    });

  await repo.addPlayer(team.id, player!.id, coach!.id);
  await repo.addPlayer(team.id, player!.id, coach!.id); // already active: silent
  await repo.assignAssistant(team.id, assistant!.id, ["MANAGE_LINEUP"], coach!.id);
  await deliver();
  assert.equal(await noticesFor(player!.id, "TEAM_PLAYER_ADDED"), 1);
  assert.equal(await noticesFor(assistant!.id, "TEAM_PLAYER_ADDED"), 0); // the Assistant notice covers it
  assert.equal(await noticesFor(assistant!.id, "TEAM_ASSISTANT_ASSIGNED"), 1);
  assert.equal(await noticesFor(coach!.id, "TEAM_PLAYER_ADDED"), 0);

  await repo.revokeAssistant(team.id, assistant!.id, coach!.id);
  await repo.revokeAssistant(team.id, assistant!.id, coach!.id); // nothing to revoke: silent
  await deliver();
  assert.equal(await noticesFor(assistant!.id, "TEAM_ASSISTANT_REVOKED"), 1);
  // Redelivery never repeats a notice.
  await deliver();
  assert.equal(await noticesFor(assistant!.id, "TEAM_ASSISTANT_REVOKED"), 1);

  assert.equal(
    notificationActionHref("TEAM_ASSISTANT_ASSIGNED", "TEAM", team.id),
    `/teams/${team.id}`,
  );
  assert.ok(!notificationTypesForView("9").includes("TEAM_PLAYER_ADDED"));
  assert.ok(notificationTypesForView("10").includes("TEAM_PLAYER_ADDED"));
  assert.ok(notificationTypesForView("10").includes("TEAM_GAME_SCHEDULE_CONFIRMED"));
});

test("Card notices reach only the carded player, never carry the reason, and a lifted Red is announced too", async () => {
  const [coach, player] = await Promise.all(
    Array.from({ length: 2 }, () => db.user.create({ data: {} })),
  );
  const team = await db.team.create({
    data: { name: "Cards", slug: `cards-${coach!.id}`, createdByUserId: coach!.id },
  });
  await db.teamPlayer.create({ data: { teamId: team.id, userId: player!.id, positions: [] } });
  const repo = new PrismaTeamDisciplineRepository(db);
  const handler = createTeamActivityNotificationHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: team.id },
      orderBy: { createdAt: "asc" },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
  };
  const count = (userId: string, type: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: type as "TEAM_CARD_VOIDED", contextId: team.id },
    });
  const issue = (reason: string) =>
    repo.issueYellow({
      teamId: team.id,
      userId: player!.id,
      issuedByUserId: coach!.id,
      gameId: null,
      reason,
      now: new Date(),
    });

  const first = await issue("late tackle");
  await issue("second offence");
  await deliver();
  assert.equal(await count(player!.id, "TEAM_YELLOW_CARD_ISSUED"), 2);
  assert.equal(await count(player!.id, "TEAM_RED_CARD_ISSUED"), 1);
  assert.equal(await count(coach!.id, "TEAM_YELLOW_CARD_ISSUED"), 0);
  const stored = await db.userNotification.findMany({ where: { contextId: team.id } });
  assert.ok(!JSON.stringify(stored).includes("late tackle"));

  // Voiding the consumed Yellow voids it and lifts the Red: two notices, redelivery adds none.
  const yellow = await db.teamDisciplineCard.findFirstOrThrow({
    where: { teamId: team.id, userId: player!.id, kind: "YELLOW" },
    orderBy: { createdAt: "asc" },
  });
  await repo.voidCard({
    teamId: team.id,
    cardId: yellow.id,
    voidedByUserId: coach!.id,
    reason: "mistake",
    now: new Date(),
  });
  await deliver();
  await deliver();
  assert.equal(await count(player!.id, "TEAM_CARD_VOIDED"), 2);
  assert.equal(await count(coach!.id, "TEAM_CARD_VOIDED"), 0);
  assert.ok(first);
});

test("A delayed Red notice is silent once that Red was lifted, and each notice is checked against its own card", async () => {
  const [coach, player] = await Promise.all(
    Array.from({ length: 2 }, () => db.user.create({ data: {} })),
  );
  const team = await db.team.create({
    data: { name: "Lifted", slug: `lifted-${coach!.id}`, createdByUserId: coach!.id },
  });
  await db.teamPlayer.create({ data: { teamId: team.id, userId: player!.id, positions: [] } });
  const repo = new PrismaTeamDisciplineRepository(db);
  const handler = createTeamActivityNotificationHandler(db);
  const issue = () =>
    repo.issueYellow({
      teamId: team.id,
      userId: player!.id,
      issuedByUserId: coach!.id,
      gameId: null,
      reason: "x",
      now: new Date(),
    });
  await issue();
  await issue(); // second Yellow: automatic Red
  const yellow = await db.teamDisciplineCard.findFirstOrThrow({
    where: { teamId: team.id, kind: "YELLOW" },
    orderBy: { createdAt: "asc" },
  });
  await repo.voidCard({
    teamId: team.id,
    cardId: yellow.id,
    voidedByUserId: coach!.id,
    reason: "mistake",
    now: new Date(),
  });
  // Nothing was delivered yet: the Red no longer stands, so only it stays silent.
  const events = await db.outboxEvent.findMany({
    where: { topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC, aggregateId: team.id },
    orderBy: { createdAt: "asc" },
  });
  for (const event of events)
    await handler({ id: event.id, topic: event.topic, payload: event.payload });
  const count = (type: string) =>
    db.userNotification.count({
      where: { recipientUserId: player!.id, type: type as "TEAM_CARD_VOIDED", contextId: team.id },
    });
  assert.equal(await count("TEAM_YELLOW_CARD_ISSUED"), 2);
  assert.equal(await count("TEAM_RED_CARD_ISSUED"), 0);
  assert.equal(await count("TEAM_CARD_VOIDED"), 2);

  // A notice pointing at another card of the same kind is not validated by this one.
  const other = events.find(
    (event) => (event.payload as { type: string }).type === "TEAM_CARD_VOIDED",
  )!;
  await db.userNotification.deleteMany({ where: { contextId: team.id } });
  await handler({
    id: `${other.id}-x`,
    topic: other.topic,
    payload: { ...(other.payload as object), cardId: "missing-card" },
  });
  assert.equal(await count("TEAM_CARD_VOIDED"), 0);
});
