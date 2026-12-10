import assert from "node:assert/strict";
import test from "node:test";
import { TEAM_GAME_CHECK_IN_REMINDER_TOPIC } from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { enqueueTeamGameCheckInReminders } from "../apps/worker/src/teams/team-game-check-in-reminder.js";
import { createTeamGameCheckInReminderHandler } from "../apps/worker/src/notifications/team-game-check-in-reminder.js";

const db = getDatabaseClient();
const MINUTE = 60 * 1000;

test("check-in reminders reach only squad members who still need to check in, once per schedule", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const [coach, awayCoach, waiting, checkedIn, removed] = await Promise.all(
    Array.from({ length: 5 }, () => db.user.create({ data: {} })),
  );
  const home = await db.team.create({
    data: { slug: `cr-h-${suffix}`, name: "Reminder Home", createdByUserId: coach!.id },
  });
  const away = await db.team.create({
    data: { slug: `cr-a-${suffix}`, name: "Reminder Away", createdByUserId: awayCoach!.id },
  });
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: coach!.id,
      format: "FIVE_V_FIVE",
      status: "ACCEPTED",
    },
  });
  const now = new Date();
  const kickoff = new Date(now.getTime() + 30 * MINUTE);
  const game = await db.teamGame.create({
    data: {
      challengeId: challenge.id,
      format: "FIVE_V_FIVE",
      homeTeamId: home.id,
      awayTeamId: away.id,
      status: "CONFIRMED",
      scheduledAt: kickoff,
    },
  });
  for (const user of [waiting!, checkedIn!, removed!])
    await db.teamGameParticipant.create({
      data: {
        gameId: game.id,
        teamId: home.id,
        side: "HOME",
        userId: user.id,
        source: "GUEST",
        selectedByUserId: coach!.id,
        ...(user.id === removed!.id ? { removedAt: now } : {}),
      },
    });
  await db.teamGameCheckIn.create({ data: { gameId: game.id, userId: checkedIn!.id } });

  assert.equal((await enqueueTeamGameCheckInReminders(db, now)).enqueued, 1);
  // Reruns and overlaps enqueue nothing new for the same schedule.
  assert.equal((await enqueueTeamGameCheckInReminders(db, now)).enqueued, 0);

  const handler = createTeamGameCheckInReminderHandler(db);
  const deliver = async () => {
    const events = await db.outboxEvent.findMany({
      where: { topic: TEAM_GAME_CHECK_IN_REMINDER_TOPIC, aggregateId: game.id },
    });
    for (const event of events)
      await handler({ id: event.id, topic: event.topic, payload: event.payload });
  };
  const notices = (userId: string) =>
    db.userNotification.count({
      where: { recipientUserId: userId, type: "TEAM_GAME_CHECK_IN_OPEN", contextId: game.id },
    });
  await deliver();
  await deliver();
  assert.equal(await notices(waiting!.id), 1);
  assert.equal(await notices(checkedIn!.id), 0);
  assert.equal(await notices(removed!.id), 0);

  // Delivery re-checks: a player who checked in, or a cancelled game, gets nothing from a late event.
  await db.userNotification.deleteMany({ where: { contextId: game.id } });
  await db.teamGameCheckIn.create({ data: { gameId: game.id, userId: waiting!.id } });
  await deliver();
  assert.equal(await notices(waiting!.id), 0);
  await db.teamGameCheckIn.deleteMany({ where: { gameId: game.id, userId: waiting!.id } });
  await db.teamGame.update({ where: { id: game.id }, data: { status: "CANCELLED" } });
  await deliver();
  assert.equal(await notices(waiting!.id), 0);
  // A game outside the window is not swept.
  await db.teamGame.update({
    where: { id: game.id },
    data: { status: "CONFIRMED", scheduledAt: new Date(now.getTime() + 5 * 60 * MINUTE) },
  });
  assert.equal((await enqueueTeamGameCheckInReminders(db, now)).enqueued, 0);
});
