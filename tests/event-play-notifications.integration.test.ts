import assert from "node:assert/strict";
import test from "node:test";
import {
  EVENT_CANCELLED_NOTIFY_TOPIC,
  EVENT_INVITATION_NOTIFY_TOPIC,
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
} from "@hooma/contracts/events";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import {
  createEventCancelledNotificationHandler,
  createEventInvitationNotificationHandler,
  createEventWaitlistPromotedNotificationHandler,
} from "../apps/worker/src/notifications/event-play-notifications.js";

const db: PrismaClient = getDatabaseClient();
const repository = new PrismaEventRepository(db);
const HOUR = 60 * 60_000;

async function fixture() {
  const users = await Promise.all(Array.from({ length: 4 }, () => db.user.create({ data: {} })));
  const [creator, first, second, stranger] = users;
  const game = await db.event.create({
    data: {
      createdByUserId: creator!.id,
      type: "PLAY",
      title: "Play notices",
      capacity: 1,
      startsAt: new Date(Date.now() + 48 * HOUR),
      timezone: "Africa/Tunis",
      playDetails: {
        create: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
      },
    },
  });
  const cleanup = async () => {
    await db.outboxEvent.deleteMany({ where: { aggregateId: game.id } });
    await db.userNotification.deleteMany({ where: { contextId: game.id } });
    await db.event.deleteMany({ where: { id: game.id } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  };
  const rows = (topic: string) =>
    db.outboxEvent.findMany({
      where: { topic, aggregateId: game.id },
      orderBy: { createdAt: "asc" },
    });
  const deliver = async (topic: string, handler: (event: never) => Promise<void>) => {
    for (const row of await rows(topic)) {
      await handler({ id: row.id, topic: row.topic, payload: row.payload } as never);
    }
  };
  const notices = (type: string, userId?: string) =>
    db.userNotification.count({
      where: {
        type: type as never,
        contextId: game.id,
        ...(userId ? { recipientUserId: userId } : {}),
      },
    });
  return {
    creator: creator!,
    first: first!,
    second: second!,
    stranger: stranger!,
    game,
    cleanup,
    rows,
    deliver,
    notices,
  };
}

test("Play withdrawal at kickoff does not promote or notify a waitlisted player", async (t) => {
  const f = await fixture();
  try {
    const kickoff = new Date();
    await db.event.update({ where: { id: f.game.id }, data: { startsAt: kickoff } });
    await db.eventRsvp.createMany({
      data: [
        { eventId: f.game.id, userId: f.first.id, status: "CONFIRMED" },
        { eventId: f.game.id, userId: f.second.id, status: "WAITLISTED", waitlistSequence: 1n },
      ],
    });
    t.mock.timers.enable({ apis: ["Date"], now: kickoff });

    assert.deepEqual(await repository.cancelRsvp(f.game.id, f.first.id), {
      cancelled: true,
      promotedUserId: null,
    });
    assert.equal((await repository.getRsvp(f.game.id, f.first.id))?.status, "CANCELLED");
    assert.equal((await repository.getRsvp(f.game.id, f.second.id))?.status, "WAITLISTED");
    assert.equal((await f.rows(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC)).length, 0);
    assert.equal(await f.notices("EVENT_WAITLIST_PROMOTED", f.second.id), 0);
  } finally {
    t.mock.timers.reset();
    await f.cleanup();
  }
});

test("waitlist promotion is announced per episode, never repeated by a retry", async () => {
  const f = await fixture();
  const handler = createEventWaitlistPromotedNotificationHandler(db);
  try {
    await db.eventRsvp.createMany({
      data: [
        { eventId: f.game.id, userId: f.first.id, status: "CONFIRMED" },
        { eventId: f.game.id, userId: f.second.id, status: "WAITLISTED", waitlistSequence: 1n },
      ],
    });
    assert.equal((await repository.cancelRsvp(f.game.id, f.first.id)).promotedUserId, f.second.id);
    await f.deliver(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC, handler);
    await f.deliver(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC, handler);
    assert.equal(
      await f.notices("EVENT_WAITLIST_PROMOTED", f.second.id),
      1,
      "a retry repeats nothing",
    );

    // The same player leaves, rejoins the waitlist and is promoted again: a second, valid episode.
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.second.id } },
      data: { status: "WAITLISTED", waitlistSequence: 2n },
    });
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.first.id } },
      data: { status: "CONFIRMED", waitlistSequence: null },
    });
    await repository.cancelRsvp(f.game.id, f.first.id);
    await f.deliver(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC, handler);
    assert.equal(await f.notices("EVENT_WAITLIST_PROMOTED", f.second.id), 2);

    // Leaving before delivery withdraws the notice.
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.second.id } },
      data: { status: "WAITLISTED", waitlistSequence: 3n },
    });
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.first.id } },
      data: { status: "CONFIRMED", waitlistSequence: null },
    });
    await repository.cancelRsvp(f.game.id, f.first.id);
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.second.id } },
      data: { status: "CANCELLED" },
    });
    await f.deliver(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC, handler);
    assert.equal(await f.notices("EVENT_WAITLIST_PROMOTED", f.second.id), 2);
  } finally {
    await f.cleanup();
  }
});

test("an invitation notifies once per new or re-opened invite, and only while it is pending", async () => {
  const f = await fixture();
  const handler = createEventInvitationNotificationHandler(db);
  try {
    await repository.upsertPlayerInvite(f.game.id, f.stranger.id, f.creator.id);
    await repository.upsertPlayerInvite(f.game.id, f.stranger.id, f.creator.id);
    assert.equal(
      (await f.rows(EVENT_INVITATION_NOTIFY_TOPIC)).length,
      1,
      "pressing Invite again is silent",
    );
    await f.deliver(EVENT_INVITATION_NOTIFY_TOPIC, handler);
    await f.deliver(EVENT_INVITATION_NOTIFY_TOPIC, handler);
    assert.equal(await f.notices("EVENT_INVITATION_RECEIVED", f.stranger.id), 1);

    await db.eventPlayerInvite.update({
      where: { eventId_targetUserId: { eventId: f.game.id, targetUserId: f.stranger.id } },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    await repository.upsertPlayerInvite(f.game.id, f.stranger.id, f.creator.id);
    assert.equal(
      (await f.rows(EVENT_INVITATION_NOTIFY_TOPIC)).length,
      2,
      "a re-opened invite is a new episode",
    );
    await f.deliver(EVENT_INVITATION_NOTIFY_TOPIC, handler);
    assert.equal(await f.notices("EVENT_INVITATION_RECEIVED", f.stranger.id), 2);

    await db.eventPlayerInvite.update({
      where: { eventId_targetUserId: { eventId: f.game.id, targetUserId: f.stranger.id } },
      data: { status: "ACCEPTED" },
    });
    await repository.upsertPlayerInvite(f.game.id, f.second.id, f.creator.id);
    await db.eventPlayerInvite.update({
      where: { eventId_targetUserId: { eventId: f.game.id, targetUserId: f.second.id } },
      data: { status: "CANCELLED" },
    });
    await f.deliver(EVENT_INVITATION_NOTIFY_TOPIC, handler);
    assert.equal(
      await f.notices("EVENT_INVITATION_RECEIVED", f.second.id),
      0,
      "a withdrawn invite is not announced",
    );
  } finally {
    await f.cleanup();
  }
});

test("organiser cancellation notifies joined players once and leaves the game readable only to its own people", async () => {
  const f = await fixture();
  const handler = createEventCancelledNotificationHandler(db);
  try {
    await db.eventRsvp.createMany({
      data: [
        { eventId: f.game.id, userId: f.first.id, status: "CONFIRMED" },
        { eventId: f.game.id, userId: f.second.id, status: "WAITLISTED", waitlistSequence: 1n },
        { eventId: f.game.id, userId: f.stranger.id, status: "CANCELLED" },
      ],
    });
    await repository.cancel(f.game.id);
    await assert.rejects(() => repository.cancel(f.game.id), /EVENT_NOT_CANCELLABLE/);
    assert.equal(
      (await f.rows(EVENT_CANCELLED_NOTIFY_TOPIC)).length,
      1,
      "one cancellation, one row",
    );
    await f.deliver(EVENT_CANCELLED_NOTIFY_TOPIC, handler);
    await f.deliver(EVENT_CANCELLED_NOTIFY_TOPIC, handler);
    assert.equal(await f.notices("EVENT_CANCELLED", f.first.id), 1);
    assert.equal(await f.notices("EVENT_CANCELLED", f.second.id), 1);
    assert.equal(await f.notices("EVENT_CANCELLED", f.creator.id), 0, "not the organiser");
    assert.equal(await f.notices("EVENT_CANCELLED", f.stranger.id), 0, "not someone who had left");

    assert.equal(await repository.canViewCancelledPlay(f.game.id, f.first.id), true);
    assert.equal(await repository.canViewCancelledPlay(f.game.id, f.creator.id), true);
    assert.equal(await repository.canViewCancelledPlay(f.game.id, f.stranger.id), false);
    assert.equal(
      await repository.canAccessPlay(f.game.id, f.first.id),
      false,
      "joining stays closed",
    );
    assert.equal(await repository.getPublic(f.game.id), null, "public reads stay closed");
    assert.equal((await repository.getPublic(f.game.id, true))?.status, "CANCELLED");
  } finally {
    await f.cleanup();
  }
});

test("a delayed row from an older episode does not notify once a newer episode exists", async () => {
  const f = await fixture();
  try {
    await db.eventRsvp.createMany({
      data: [
        { eventId: f.game.id, userId: f.first.id, status: "CONFIRMED" },
        { eventId: f.game.id, userId: f.second.id, status: "WAITLISTED", waitlistSequence: 1n },
      ],
    });
    await repository.cancelRsvp(f.game.id, f.first.id);
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.second.id } },
      data: { status: "WAITLISTED", waitlistSequence: 2n },
    });
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: f.game.id, userId: f.first.id } },
      data: { status: "CONFIRMED", waitlistSequence: null },
    });
    await repository.cancelRsvp(f.game.id, f.first.id);
    assert.equal((await f.rows(EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC)).length, 2);
    await f.deliver(
      EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
      createEventWaitlistPromotedNotificationHandler(db),
    );
    assert.equal(
      await f.notices("EVENT_WAITLIST_PROMOTED", f.second.id),
      1,
      "one notice, from the newest episode",
    );

    await repository.upsertPlayerInvite(f.game.id, f.stranger.id, f.creator.id);
    await db.eventPlayerInvite.update({
      where: { eventId_targetUserId: { eventId: f.game.id, targetUserId: f.stranger.id } },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    await repository.upsertPlayerInvite(f.game.id, f.stranger.id, f.creator.id);
    assert.equal((await f.rows(EVENT_INVITATION_NOTIFY_TOPIC)).length, 2);
    await f.deliver(EVENT_INVITATION_NOTIFY_TOPIC, createEventInvitationNotificationHandler(db));
    assert.equal(
      await f.notices("EVENT_INVITATION_RECEIVED", f.stranger.id),
      1,
      "one notice, from the newest episode",
    );
  } finally {
    await f.cleanup();
  }
});
