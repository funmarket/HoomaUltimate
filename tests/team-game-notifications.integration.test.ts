import assert from "node:assert/strict";
import test from "node:test";
import { TEAM_GAME_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameGuestRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-guest.repository.js";
import { PrismaTeamGameLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { PrismaTeamGameScheduleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-schedule.repository.js";
import { createTeamGameNotificationHandler } from "../apps/worker/src/notifications/team-game-notification.js";

const db = getDatabaseClient();
const HOUR = 60 * 60 * 1000;

test("Team game notices reach the right people, only while they are still true, in one transaction with the change", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const [homeCoach, awayCoach, assistant, player, guest] = await Promise.all(
    Array.from({ length: 5 }, () => db.user.create({ data: {} })),
  );
  const home = await db.team.create({
    data: { slug: `tn-h-${suffix}`, name: "Notice Home", createdByUserId: homeCoach!.id },
  });
  const away = await db.team.create({
    data: { slug: `tn-a-${suffix}`, name: "Notice Away", createdByUserId: awayCoach!.id },
  });
  await db.teamResponsibilityAssignment.createMany({
    data: [
      { teamId: home.id, userId: homeCoach!.id, role: "COACH" },
      { teamId: away.id, userId: awayCoach!.id, role: "COACH" },
      { teamId: away.id, userId: assistant!.id, role: "ASSISTANT" },
    ],
  });
  await db.teamCapabilityGrant.create({
    data: {
      teamId: away.id,
      userId: assistant!.id,
      capability: "MANAGE_TEAM_EVENTS",
      grantedBy: awayCoach!.id,
    },
  });
  // The AWAY Team belongs to a Community: its Founder may answer a proposal, a plain member may not.
  const [founder, communityMember] = await Promise.all(
    Array.from({ length: 2 }, () => db.user.create({ data: {} })),
  );
  const community = await db.community.create({
    data: { slug: `tn-c-${suffix}`, name: "Notice Community", createdByUserId: founder!.id },
  });
  await db.communityMembership.createMany({
    data: [
      { communityId: community.id, userId: founder!.id, role: "FOUNDER" },
      { communityId: community.id, userId: communityMember!.id, role: "MEMBER" },
    ],
  });
  await db.team.update({ where: { id: away.id }, data: { communityId: community.id } });
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: homeCoach!.id,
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
      scheduledAt: new Date(Date.now() + 24 * HOUR),
    },
  });
  await db.teamGameParticipant.create({
    data: {
      gameId: game.id,
      teamId: home.id,
      side: "HOME",
      userId: player!.id,
      source: "GUEST",
      selectedByUserId: homeCoach!.id,
    },
  });

  const handler = createTeamGameNotificationHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_GAME_NOTIFICATION_TOPIC, aggregateId: game.id },
      orderBy: { createdAt: "asc" },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
    return events.length;
  };
  const noticesFor = async (userId: string, type: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: type as "TEAM_GAME_CANCELLED", contextId: game.id },
    });

  // Guest invitation: the invitee only.
  const guests = new PrismaTeamGameGuestRepository(db);
  assert.equal(
    await guests.invite({
      gameId: game.id,
      teamId: home.id,
      side: "HOME",
      invitedUserId: guest!.id,
      invitedByUserId: homeCoach!.id,
    }),
    "INVITED",
  );
  // Schedule proposal from HOME: the AWAY Coach and its granted assistant, never the proposer.
  const schedule = new PrismaTeamGameScheduleRepository(db);
  const proposed = await schedule.propose({
    gameId: game.id,
    teamId: home.id,
    userId: homeCoach!.id,
    details: {
      startsAt: new Date(Date.now() + 48 * HOUR),
      endsAt: new Date(Date.now() + 49 * HOUR),
    },
  });
  assert.equal(proposed.status, "OK");
  assert.equal(await deliver(), 2);
  assert.equal(await noticesFor(guest!.id, "TEAM_GAME_GUEST_INVITED"), 1);
  assert.equal(await noticesFor(awayCoach!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 1);
  assert.equal(await noticesFor(assistant!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 1);
  assert.equal(await noticesFor(founder!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 1);
  assert.equal(await noticesFor(communityMember!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 0);
  assert.equal(await noticesFor(homeCoach!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 0);
  assert.equal(await noticesFor(player!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 0);
  // Redelivery of the same Outbox rows never repeats a notice.
  await deliver();
  assert.equal(await noticesFor(awayCoach!.id, "TEAM_GAME_SCHEDULE_PROPOSED"), 1);

  // A cancelled invitation or withdrawn proposal is no longer announced if delivery was late.
  const late = await db.outboxEvent.create({
    data: {
      topic: TEAM_GAME_NOTIFICATION_TOPIC,
      aggregateType: "TeamGame",
      aggregateId: game.id,
      payload: {
        type: "TEAM_GAME_GUEST_INVITED",
        gameId: game.id,
        referenceId: (await db.teamGameGuestInvite.findFirstOrThrow({ where: { gameId: game.id } }))
          .id,
        actorUserId: homeCoach!.id,
        occurredAt: new Date().toISOString(),
      },
    },
  });
  await db.teamGameGuestInvite.updateMany({
    where: { gameId: game.id },
    data: { status: "CANCELLED" },
  });
  await handler({ id: late.id, topic: late.topic, payload: late.payload });
  assert.equal(await noticesFor(guest!.id, "TEAM_GAME_GUEST_INVITED"), 1);

  // Cancellation by the AWAY Coach: squad and the other Coach hear, the actor does not.
  const lifecycle = new PrismaTeamGameLifecycleRepository(db);
  assert.equal(await lifecycle.cancel(game.id, awayCoach!.id, new Date()), true);
  await deliver();
  assert.equal(await noticesFor(player!.id, "TEAM_GAME_CANCELLED"), 1);
  assert.equal(await noticesFor(homeCoach!.id, "TEAM_GAME_CANCELLED"), 1);
  assert.equal(await noticesFor(awayCoach!.id, "TEAM_GAME_CANCELLED"), 0);
});
