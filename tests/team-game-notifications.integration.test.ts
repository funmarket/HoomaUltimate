import assert from "node:assert/strict";
import test from "node:test";
import { TEAM_GAME_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameGuestRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-guest.repository.js";
import { PrismaTeamGameLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { PrismaTeamGameTacticsRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-tactics.repository.js";
import { PrismaTeamGameSquadRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-squad.repository.js";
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

test("Schedule outcome and squad changes notify exactly the affected people", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const [homeCoach, awayCoach, homePlayer, awayPlayer, outsider] = await Promise.all(
    Array.from({ length: 5 }, () => db.user.create({ data: {} })),
  );
  const [home, away] = await Promise.all(
    (["h", "a"] as const).map((key) =>
      db.team.create({
        data: {
          slug: `tr-${key}-${suffix}`,
          name: `Outcome ${key}`,
          createdByUserId: (key === "h" ? homeCoach : awayCoach)!.id,
        },
      }),
    ),
  );
  await db.teamResponsibilityAssignment.createMany({
    data: [
      { teamId: home.id, userId: homeCoach!.id, role: "COACH" },
      { teamId: away.id, userId: awayCoach!.id, role: "COACH" },
    ],
  });
  await db.teamPlayer.createMany({
    data: [
      { teamId: home.id, userId: homePlayer!.id },
      { teamId: away.id, userId: awayPlayer!.id },
    ],
  });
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
  const handler = createTeamGameNotificationHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_GAME_NOTIFICATION_TOPIC, aggregateId: game.id },
      orderBy: { createdAt: "asc" },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
  };
  const noticesFor = (userId: string, type: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: type as "TEAM_GAME_CANCELLED", contextId: game.id },
    });

  // Squad selection and removal tell the player and nobody else.
  const squad = new PrismaTeamGameSquadRepository(db);
  const add = (userId: string, teamId: string, side: "HOME" | "AWAY", by: string) =>
    squad.addPlayer({ gameId: game.id, teamId, side, userId, selectedByUserId: by });
  assert.equal(await add(homePlayer!.id, home.id, "HOME", homeCoach!.id), "ADDED");
  assert.equal(await add(awayPlayer!.id, away.id, "AWAY", awayCoach!.id), "ADDED");
  await deliver();
  assert.equal(await noticesFor(homePlayer!.id, "TEAM_GAME_SQUAD_SELECTED"), 1);
  assert.equal(await noticesFor(awayPlayer!.id, "TEAM_GAME_SQUAD_SELECTED"), 1);
  assert.equal(await noticesFor(outsider!.id, "TEAM_GAME_SQUAD_SELECTED"), 0);
  assert.equal(
    await squad.removePlayer({
      gameId: game.id,
      side: "AWAY",
      userId: awayPlayer!.id,
      removedByUserId: awayCoach!.id,
    }),
    "REMOVED",
  );
  await deliver();
  assert.equal(await noticesFor(awayPlayer!.id, "TEAM_GAME_SQUAD_REMOVED"), 1);
  // Re-selecting the removed player is announced again as a new selection.
  assert.equal(await add(awayPlayer!.id, away.id, "AWAY", awayCoach!.id), "ADDED");

  // A declined time reaches the proposing Team's managers only.
  const schedule = new PrismaTeamGameScheduleRepository(db);
  const first = await schedule.propose({
    gameId: game.id,
    teamId: home.id,
    userId: homeCoach!.id,
    details: {
      startsAt: new Date(Date.now() + 48 * HOUR),
      endsAt: new Date(Date.now() + 49 * HOUR),
    },
  });
  assert.equal(first.status, "OK");
  const firstProposal = first.status === "OK" ? first.value : null;
  await schedule.respond({
    gameId: game.id,
    proposalId: firstProposal!.id,
    userId: awayCoach!.id,
    decision: "DECLINE",
    now: new Date(),
  });
  await deliver();
  assert.equal(await noticesFor(homeCoach!.id, "TEAM_GAME_SCHEDULE_DECLINED"), 1);
  assert.equal(await noticesFor(awayCoach!.id, "TEAM_GAME_SCHEDULE_DECLINED"), 0);
  assert.equal(await noticesFor(homePlayer!.id, "TEAM_GAME_SCHEDULE_DECLINED"), 0);

  // A confirmed reschedule reaches both managers and both squads, never the responder.
  const second = await schedule.propose({
    gameId: game.id,
    teamId: home.id,
    userId: homeCoach!.id,
    details: {
      startsAt: new Date(Date.now() + 72 * HOUR),
      endsAt: new Date(Date.now() + 73 * HOUR),
    },
  });
  const secondProposal = second.status === "OK" ? second.value : null;
  await schedule.respond({
    gameId: game.id,
    proposalId: secondProposal!.id,
    userId: awayCoach!.id,
    decision: "ACCEPT",
    now: new Date(),
  });
  await deliver();
  for (const id of [homeCoach!.id, homePlayer!.id, awayPlayer!.id])
    assert.equal(await noticesFor(id, "TEAM_GAME_SCHEDULE_CONFIRMED"), 1);
  assert.equal(await noticesFor(awayCoach!.id, "TEAM_GAME_SCHEDULE_CONFIRMED"), 0);
  assert.equal(await noticesFor(outsider!.id, "TEAM_GAME_SCHEDULE_CONFIRMED"), 0);
  // A withdrawn proposal says nothing.
  const outbox = await db.outboxEvent.count({
    where: { topic: TEAM_GAME_NOTIFICATION_TOPIC, aggregateId: game.id },
  });
  const third = await schedule.propose({
    gameId: game.id,
    teamId: home.id,
    userId: homeCoach!.id,
    details: {
      startsAt: new Date(Date.now() + 96 * HOUR),
      endsAt: new Date(Date.now() + 97 * HOUR),
    },
  });
  await schedule.respond({
    gameId: game.id,
    proposalId: (third.status === "OK" ? third.value : null)!.id,
    userId: homeCoach!.id,
    decision: "WITHDRAW",
    now: new Date(),
  });
  assert.equal(
    await db.outboxEvent.count({
      where: { topic: TEAM_GAME_NOTIFICATION_TOPIC, aggregateId: game.id },
    }),
    outbox + 1,
  );
});

test("Publishing a lineup tells only newly named starters, and delivery re-checks the lineup", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const [coach, awayCoach, keep, added] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const [home, away] = await Promise.all(
    [coach!, awayCoach!].map((owner, index) =>
      db.team.create({
        data: {
          slug: `st-${index}-${suffix}`,
          name: `Starter ${index}`,
          createdByUserId: owner.id,
        },
      }),
    ),
  );
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home!.id,
      challengedTeamId: away!.id,
      createdByUserId: coach!.id,
      format: "FIVE_V_FIVE",
      status: "ACCEPTED",
    },
  });
  const game = await db.teamGame.create({
    data: {
      challengeId: challenge.id,
      format: "FIVE_V_FIVE",
      homeTeamId: home!.id,
      awayTeamId: away!.id,
      status: "CONFIRMED",
      scheduledAt: new Date(Date.now() + 24 * HOUR),
    },
  });
  const [keepRow, addedRow] = await Promise.all(
    [keep!, added!].map((user) =>
      db.teamGameParticipant.create({
        data: {
          gameId: game.id,
          teamId: home!.id,
          side: "HOME",
          userId: user.id,
          source: "GUEST",
          selectedByUserId: coach!.id,
        },
      }),
    ),
  );
  const repo = new PrismaTeamGameTacticsRepository(db);
  const save = (participantIds: string[], published: boolean) =>
    repo.saveFormation({
      gameId: game.id,
      teamId: home!.id,
      side: "HOME",
      userId: coach!.id,
      formation: {
        name: "Main",
        formation: "2-2",
        matchFormat: "FIVE_V_FIVE",
        published,
        slots: participantIds.map((participantId, index) => ({
          participantId,
          position: "MID",
          x: 10 + index,
          y: 10,
        })),
        bench: [],
      },
    } as never);
  const handler = createTeamGameNotificationHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_GAME_NOTIFICATION_TOPIC, aggregateId: game.id },
      orderBy: { createdAt: "asc" },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
  };
  const count = (userId: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: "TEAM_GAME_FORMATION_STARTER", contextId: game.id },
    });

  await save([keepRow.id], false); // a draft tells nobody
  await save([keepRow.id], true);
  await deliver();
  assert.equal(await count(keep!.id), 1);
  await save([keepRow.id, addedRow.id], true); // only the newly named starter hears
  await deliver();
  await deliver();
  assert.equal(await count(keep!.id), 1);
  assert.equal(await count(added!.id), 1);
  assert.equal(await count(coach!.id), 0);
});
