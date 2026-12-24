import assert from "node:assert/strict";
import test, { after } from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { PITCH_SHARE_TARGET_NOTIFY_TOPIC } from "@hooma/contracts/pitch";
import { PrismaPitchShareTargetRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-share-target.repository.js";
import { createPitchShareTargetNotificationHandler } from "../apps/worker/src/notifications/pitch-share-target-notification.js";

const db: PrismaClient = getDatabaseClient();

// Every fixture registers its rows here so the shared integration database is left clean for later files.
const created: {
  users: string[];
  placeIds: string[];
  communityIds: string[];
  resourceIds: string[];
}[] = [];

after(async () => {
  for (const f of created) {
    await db.userNotification.deleteMany({ where: { contextId: { in: f.communityIds } } });
    await db.pitchBookingShareTarget.deleteMany({
      where: { booking: { resourceId: { in: f.resourceIds } } },
    });
    await db.pitchBooking.deleteMany({ where: { resourceId: { in: f.resourceIds } } });
    await db.pitchResource.deleteMany({ where: { id: { in: f.resourceIds } } });
    await db.place.deleteMany({ where: { id: { in: f.placeIds } } });
    await db.community.deleteMany({ where: { id: { in: f.communityIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: f.users } } });
    await db.user.deleteMany({ where: { id: { in: f.users } } });
  }
});

async function fixture(memberCount: number) {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const booker = await db.user.create({ data: {} });
  const owner = await db.user.create({ data: {} });
  const members = await Promise.all(
    Array.from({ length: memberCount }, () => db.user.create({ data: {} })),
  );
  const left = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-share-${suffix}`,
      name: `Pitch Share ${suffix}`,
      address: "1 Share Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: booker.id,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Share fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: owner.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Share field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  const community = await db.community.create({
    data: {
      slug: `pitch-share-c-${suffix}`,
      name: "Share Community",
      createdByUserId: booker.id,
      memberships: {
        create: [
          { userId: booker.id, role: "FOUNDER" },
          ...members.map((member) => ({ userId: member.id })),
          { userId: left.id, leftAt: new Date() },
        ],
      },
    },
  });
  let n = 0;
  const booking = (confirmed: boolean) => {
    n += 1;
    return db.pitchBooking.create({
      data: {
        resourceId: resource.id,
        bookedByUserId: booker.id,
        startsAt: new Date(Date.UTC(2031, 0, n, 9)),
        endsAt: new Date(Date.UTC(2031, 0, n, 10)),
        durationMinutes: 60,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: `0f1c2d3e-4a5b-4c6d-8e7f-00000000010${n}`,
        callbackPhone: "+21620123456",
        confirmedAt: confirmed ? new Date() : null,
      },
    });
  };
  const repository = new PrismaPitchShareTargetRepository(db, { findLinks: async () => new Map() });
  const handler = createPitchShareTargetNotificationHandler(db);
  async function runOutbox(shareTargetId: string) {
    for (let i = 0; i < 5; i += 1) {
      const events = await db.outboxEvent.findMany({
        where: { topic: PITCH_SHARE_TARGET_NOTIFY_TOPIC, status: "PENDING" },
        orderBy: { createdAt: "asc" },
      });
      const mine = events.filter((e) => JSON.stringify(e.payload).includes(shareTargetId));
      if (!mine.length) return;
      for (const event of mine) {
        await handler(event as never);
        await db.outboxEvent.update({ where: { id: event.id }, data: { status: "DELIVERED" } });
      }
    }
  }
  created.push({
    users: [booker.id, owner.id, left.id, ...members.map((m) => m.id)],
    placeIds: [place.id],
    communityIds: [community.id],
    resourceIds: [resource.id],
  });
  return { booker, members, left, community, booking, repository, runOutbox };
}

const shared = (db_: PrismaClient, contextId: string) =>
  db_.userNotification.findMany({
    where: { type: "PITCH_GAME_SHARED", contextId },
  });

test("sharing a confirmed game notifies current members once, never the sharer, with no booking detail", async () => {
  const f = await fixture(3);
  const b = await f.booking(true);
  const target = { targetType: "COMMUNITY" as const, targetId: f.community.id };
  await f.repository.addTarget({ bookingId: b.id, userId: f.booker.id, target });
  await f.repository.addTarget({ bookingId: b.id, userId: f.booker.id, target });
  const row = await db.pitchBookingShareTarget.findFirstOrThrow({ where: { bookingId: b.id } });
  await f.runOutbox(row.id);
  await f.runOutbox(row.id);
  const notices = await shared(db, f.community.id);
  assert.deepEqual(
    notices.map((n) => n.recipientUserId).sort(),
    f.members.map((m) => m.id).sort(),
    "members only: no sharer, no former member",
  );
  for (const notice of notices) {
    assert.equal(notice.actorUserId, f.booker.id);
    assert.equal(notice.contextType, "COMMUNITY");
    assert.ok(!JSON.stringify(notice).includes(b.id), "no booking id in the notice");
  }
});

test("an unconfirmed reservation notifies nobody; a cancelled game stays silent", async () => {
  const f = await fixture(2);
  const pending = await f.booking(false);
  const target = { targetType: "COMMUNITY" as const, targetId: f.community.id };
  await f.repository.addTarget({ bookingId: pending.id, userId: f.booker.id, target });
  const row0 = await db.pitchBookingShareTarget.findFirstOrThrow({
    where: { bookingId: pending.id },
  });
  assert.equal(
    await db.outboxEvent.count({ where: { id: `pitch-share-target-notify:${row0.id}` } }),
    0,
    "no intent while the venue has not confirmed",
  );
  const confirmed = await f.booking(true);
  await f.repository.addTarget({ bookingId: confirmed.id, userId: f.booker.id, target });
  const row = await db.pitchBookingShareTarget.findFirstOrThrow({
    where: { bookingId: confirmed.id },
  });
  await db.pitchBooking.update({ where: { id: confirmed.id }, data: { status: "CANCELLED" } });
  await f.runOutbox(row.id);
  assert.equal((await shared(db, f.community.id)).length, 0);
});

test("a large group is delivered in bounded pages through the Outbox continuation", async () => {
  const f = await fixture(205);
  const b = await f.booking(true);
  await f.repository.addTarget({
    bookingId: b.id,
    userId: f.booker.id,
    target: { targetType: "COMMUNITY", targetId: f.community.id },
  });
  const row = await db.pitchBookingShareTarget.findFirstOrThrow({ where: { bookingId: b.id } });
  await f.runOutbox(row.id);
  assert.equal((await shared(db, f.community.id)).length, 205);
});
