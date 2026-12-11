import assert from "node:assert/strict";
import test from "node:test";
import { TEAM_ACTIVITY_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { TeamJoinRequestService } from "../apps/api/src/modules/teams/application/team-join-request.service.js";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";
import { PrismaTeamJoinRequestRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-join-request.repository.js";
import { createTeamActivityNotificationHandler } from "../apps/worker/src/notifications/team-activity-notification.js";

const db = getDatabaseClient();

async function code(action: Promise<unknown>) {
  try {
    await action;
  } catch (error) {
    if (error instanceof TeamError) return error.code;
    throw error;
  }
  return "OK";
}

test("Team join requests: one pending per player, managers decide, accepting adds the player, notices reach the right people", async () => {
  const [coach, requester, other, outsider] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const team = await db.team.create({
    data: { name: "Join", slug: `join-${coach!.id}`, createdByUserId: coach!.id },
  });
  await db.teamResponsibilityAssignment.create({
    data: { teamId: team.id, userId: coach!.id, role: "COACH" },
  });
  const managers = new Set([coach!.id]);
  const service = new TeamJoinRequestService(new PrismaTeamJoinRequestRepository(db), {
    canViewTeam: async () => true,
    requireManageRoster: async (userId) => {
      if (!managers.has(userId))
        throw new TeamError(403, "TEAM_CAPABILITY_REQUIRED", "Not allowed");
    },
  });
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
      where: {
        recipientUserId: userId,
        type: type as "TEAM_JOIN_REQUEST_RECEIVED",
        contextId: team.id,
      },
    });

  // A request is announced once to the roster managers; repeating it changes nothing.
  assert.deepEqual(await service.request(requester!.id, team.id, "Left back, 5v5"), {
    requested: true,
  });
  assert.deepEqual(await service.request(requester!.id, team.id, null), { requested: false });
  await deliver();
  assert.equal(await noticesFor(coach!.id, "TEAM_JOIN_REQUEST_RECEIVED"), 1);
  assert.equal(await noticesFor(requester!.id, "TEAM_JOIN_REQUEST_RECEIVED"), 0);
  assert.equal((await service.own(requester!.id, team.id)).request?.status, "PENDING");

  // Only roster managers see or answer requests.
  assert.equal(await code(service.listForTeam(outsider!.id, team.id)), "TEAM_CAPABILITY_REQUIRED");
  const [pending] = await service.listForTeam(coach!.id, team.id);
  assert.equal(pending!.requester.userId, requester!.id);
  assert.equal(
    await code(service.respond(outsider!.id, pending!.id, true)),
    "TEAM_CAPABILITY_REQUIRED",
  );

  // Accepting adds the active player and tells the requester once; a second answer is refused.
  assert.deepEqual(await service.respond(coach!.id, pending!.id, true), { status: "ACCEPTED" });
  assert.equal(
    await code(service.respond(coach!.id, pending!.id, false)),
    "TEAM_JOIN_REQUEST_CLOSED",
  );
  assert.ok(
    await db.teamPlayer.findFirst({
      where: { teamId: team.id, userId: requester!.id, active: true, leftAt: null },
    }),
  );
  await deliver();
  await deliver();
  assert.equal(await noticesFor(requester!.id, "TEAM_JOIN_REQUEST_ACCEPTED"), 1);
  assert.equal(await noticesFor(requester!.id, "TEAM_PLAYER_ADDED"), 0);
  assert.equal(
    await code(service.request(requester!.id, team.id, null)),
    "TEAM_JOIN_ALREADY_PLAYER",
  );
  assert.equal((await service.own(requester!.id, team.id)).isPlayer, true);

  // A pending Team offer must be answered instead of requested; a declined request can be re-sent.
  await db.teamPlayerOffer.create({
    data: { teamId: team.id, targetUserId: other!.id, offeredByUserId: coach!.id },
  });
  assert.equal(await code(service.request(other!.id, team.id, null)), "TEAM_JOIN_OFFER_PENDING");
  await db.teamPlayerOffer.deleteMany({ where: { teamId: team.id, targetUserId: other!.id } });
  await service.request(other!.id, team.id, null);
  const [second] = await service.listForTeam(coach!.id, team.id);
  assert.deepEqual(await service.respond(coach!.id, second!.id, false), { status: "DECLINED" });
  await deliver();
  assert.equal(await noticesFor(other!.id, "TEAM_JOIN_REQUEST_DECLINED"), 1);
  assert.equal(await db.teamPlayer.count({ where: { teamId: team.id, userId: other!.id } }), 0);
  assert.deepEqual(await service.request(other!.id, team.id, null), { requested: true });
  const [again] = await service.listForTeam(coach!.id, team.id);
  assert.deepEqual(await service.cancel(other!.id, again!.id), { cancelled: true });
  assert.equal(await code(service.respond(coach!.id, again!.id, true)), "TEAM_JOIN_REQUEST_CLOSED");

  // A late delivery never announces a request that is no longer pending.
  await deliver();
  assert.equal(await noticesFor(coach!.id, "TEAM_JOIN_REQUEST_RECEIVED"), 1);

  // Archived Teams take no requests.
  await db.team.update({ where: { id: team.id }, data: { status: "ARCHIVED" } });
  assert.equal(await code(service.request(outsider!.id, team.id, null)), "TEAM_NOT_FOUND");
});
