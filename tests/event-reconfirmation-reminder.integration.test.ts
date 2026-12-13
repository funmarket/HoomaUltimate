import assert from "node:assert/strict";
import test from "node:test";
import { EVENT_RECONFIRMATION_REMINDER_TOPIC } from "@hooma/contracts/events";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { enqueueEventReconfirmationReminders } from "../apps/worker/src/events/event-reconfirmation-reminder.js";
import { OutboxRepository } from "../apps/worker/src/outbox/outbox.repository.js";
import { OutboxRunner } from "../apps/worker/src/outbox/outbox.runner.js";
import { createEventReconfirmationReminderHandler } from "../apps/worker/src/notifications/event-reconfirmation-reminder-notification.js";

const db: PrismaClient = getDatabaseClient();
const HOUR = 60 * 60_000;

test("reconfirmation reminders flow through the Outbox once, to players still owing an answer", async () => {
  const users = await Promise.all(Array.from({ length: 5 }, () => db.user.create({ data: {} })));
  const [creator, pending, reconfirmed, waitlisted, late] = users;
  const make = (title: string, startsInHours: number, enabled: boolean) =>
    db.event.create({
      data: {
        timezone: "Africa/Tunis",
        createdByUserId: creator!.id,
        type: "PLAY",
        title,
        startsAt: new Date(Date.now() + startsInHours * HOUR),
        playDetails: {
          create: {
            pitchType: "FIVE_A_SIDE",
            skillLevel: "MIXED",
            format: "FIVE_V_FIVE",
            reconfirmationEnabled: enabled,
          },
        },
      },
    });
  const inside = await make("Reminder inside window", 12, true);
  const disabled = await make("Reminder disabled", 12, false);
  const farAway = await make("Reminder too early", 48, true);
  const events = [inside, disabled, farAway];
  const ids = events.map((e) => e.id);
  const handler = createEventReconfirmationReminderHandler(db);
  const queued = () =>
    db.outboxEvent.findMany({
      where: { topic: EVENT_RECONFIRMATION_REMINDER_TOPIC, aggregateId: { in: ids } },
      orderBy: { createdAt: "asc" },
    });
  const notices = () =>
    db.userNotification.findMany({
      where: { type: "EVENT_RECONFIRMATION_REMINDER", contextId: { in: ids } },
    });
  const deliver = async () => {
    for (const row of await queued()) {
      await handler({ id: row.id, topic: row.topic, payload: row.payload } as never);
    }
  };
  try {
    for (const event of events) {
      await db.eventRsvp.createMany({
        data: [
          { eventId: event.id, userId: pending!.id, status: "CONFIRMED" },
          { eventId: event.id, userId: creator!.id, status: "CONFIRMED" },
          { eventId: event.id, userId: waitlisted!.id, status: "WAITLISTED" },
          {
            eventId: event.id,
            userId: reconfirmed!.id,
            status: "CONFIRMED",
            reconfirmedAt: new Date(),
          },
        ],
      });
    }

    assert.equal((await enqueueEventReconfirmationReminders(db)).enqueued, 1);
    assert.deepEqual(
      (await queued()).map((row) => (row.payload as { userId: string }).userId).sort(),
      [pending!.id],
    );
    assert.equal(
      (await enqueueEventReconfirmationReminders(db)).enqueued,
      0,
      "reruns enqueue nothing",
    );

    await deliver();
    await deliver();
    const first = await notices();
    assert.deepEqual(
      first.map((n) => [n.contextId, n.recipientUserId, n.contextType]),
      [[inside.id, pending!.id, "EVENT"]],
      "one notice for the unconfirmed player; organiser, reconfirmed and waitlisted get none",
    );

    const result = await enqueueEventReconfirmationReminders(db, new Date(Date.now() + 40 * HOUR));
    assert.equal(result.enqueued, 1, "the far game is enqueued once its window opens");

    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: farAway.id, userId: pending!.id } },
      data: { reconfirmedAt: new Date() },
    });
    await deliver();
    assert.equal(
      (await notices()).length,
      1,
      "a reconfirmation before delivery cancels the reminder",
    );

    await db.event.update({ where: { id: inside.id }, data: { status: "CANCELLED" } });
    await db.eventRsvp.create({
      data: { eventId: inside.id, userId: late!.id, status: "CONFIRMED" },
    });
    assert.equal(
      (await enqueueEventReconfirmationReminders(db, new Date(Date.now() + 40 * HOUR))).enqueued,
      0,
      "cancelled games are not enqueued",
    );
  } finally {
    await db.outboxEvent.deleteMany({ where: { aggregateId: { in: ids } } });
    await db.userNotification.deleteMany({ where: { contextId: { in: ids } } });
    await db.event.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  }
});

test("a rescheduled game is reminded once it is back in the window, through the Outbox lifecycle", async () => {
  const [creator, player] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const game = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      createdByUserId: creator.id,
      type: "PLAY",
      title: "Reminder rescheduled",
      startsAt: new Date(Date.now() + 12 * HOUR),
      playDetails: {
        create: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
          reconfirmationEnabled: true,
        },
      },
    },
  });
  const run = () =>
    new OutboxRunner(
      new OutboxRepository(db),
      new Map([
        [EVENT_RECONFIRMATION_REMINDER_TOPIC, createEventReconfirmationReminderHandler(db)],
      ]),
    ).runOnce();
  const notices = () => db.userNotification.count({ where: { contextId: game.id } });
  const reschedule = (hours: number) =>
    db.event.update({
      where: { id: game.id },
      data: { startsAt: new Date(Date.now() + hours * HOUR) },
    });
  try {
    await db.eventRsvp.create({
      data: { eventId: game.id, userId: player.id, status: "CONFIRMED" },
    });
    assert.equal((await enqueueEventReconfirmationReminders(db)).enqueued, 1);
    await reschedule(72);
    await run();
    assert.equal(await notices(), 0, "outside the window at delivery: no reminder");

    await reschedule(10);
    assert.equal(
      (await enqueueEventReconfirmationReminders(db)).enqueued,
      1,
      "back inside the window the sweep queues a fresh event",
    );
    await run();
    assert.equal(await notices(), 1);

    await reschedule(8);
    await enqueueEventReconfirmationReminders(db);
    await run();
    assert.equal(await notices(), 1, "a further reschedule never adds a second reminder");
  } finally {
    await db.outboxEvent.deleteMany({ where: { aggregateId: game.id } });
    await db.userNotification.deleteMany({ where: { contextId: game.id } });
    await db.event.deleteMany({ where: { id: game.id } });
    await db.user.deleteMany({ where: { id: { in: [creator.id, player.id] } } });
  }
});
