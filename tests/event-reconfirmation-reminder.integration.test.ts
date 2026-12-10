import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { sendEventReconfirmationReminders } from "../apps/worker/src/events/event-reconfirmation-reminder.js";

const db: PrismaClient = getDatabaseClient();
const HOUR = 60 * 60_000;

test("reconfirmation reminders go once to unconfirmed players of opted-in games inside 24 hours", async () => {
  const users = await Promise.all(Array.from({ length: 5 }, () => db.user.create({ data: {} })));
  const [creator, pending, reconfirmed, waitlisted, late] = users;
  const play = (reconfirmationEnabled: boolean) => ({
    create: {
      pitchType: "FIVE_A_SIDE" as const,
      skillLevel: "MIXED" as const,
      format: "FIVE_V_FIVE" as const,
      reconfirmationEnabled,
    },
  });
  const make = (title: string, startsInHours: number, enabled: boolean) =>
    db.event.create({
      data: {
        createdByUserId: creator!.id,
        type: "PLAY",
        title,
        startsAt: new Date(Date.now() + startsInHours * HOUR),
        playDetails: play(enabled),
      },
    });
  const inside = await make("Reminder inside window", 12, true);
  const disabled = await make("Reminder disabled", 12, false);
  const farAway = await make("Reminder too early", 48, true);
  const events = [inside, disabled, farAway];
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
    const forEvents = () =>
      db.userNotification.findMany({
        where: {
          type: "EVENT_RECONFIRMATION_REMINDER",
          contextId: { in: events.map((e) => e.id) },
        },
      });

    await sendEventReconfirmationReminders(db);
    const first = await forEvents();
    assert.deepEqual(
      first.map((n) => [n.contextId, n.recipientUserId]),
      [[inside.id, pending!.id]],
      "only the unconfirmed confirmed player of the opted-in game inside 24 hours",
    );
    assert.equal(first[0]!.contextType, "EVENT");

    await sendEventReconfirmationReminders(db);
    assert.equal((await forEvents()).length, 1, "reruns never duplicate a reminder");

    const result = await sendEventReconfirmationReminders(db, new Date(Date.now() + 40 * HOUR));
    assert.equal(result.reminders, 1, "the far game gets its reminder once its window opens");
    assert.equal((await forEvents()).length, 2);

    await db.event.update({ where: { id: inside.id }, data: { status: "CANCELLED" } });
    await db.event.update({ where: { id: farAway.id }, data: { status: "CANCELLED" } });
    await db.eventRsvp.create({
      data: { eventId: inside.id, userId: late!.id, status: "CONFIRMED" },
    });
    await sendEventReconfirmationReminders(db, new Date(Date.now() + 40 * HOUR));
    assert.equal((await forEvents()).length, 2, "cancelled games send nothing");
  } finally {
    await db.userNotification.deleteMany({ where: { contextId: { in: events.map((e) => e.id) } } });
    await db.event.deleteMany({ where: { id: { in: events.map((e) => e.id) } } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  }
});
