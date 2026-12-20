import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import type { EventCreateInput } from "@hooma/contracts";
import { PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC } from "@hooma/contracts/pitch";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { EventService } from "../apps/api/src/modules/events/application/event.service.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";
import { PitchBookingPlayReader } from "../apps/api/src/modules/pitch/application/pitch-booking-play.reader.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";
import { PrismaPitchBookingLifecycleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-lifecycle.repository.js";
import { PrismaPitchBookingPlayRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-play.repository.js";
import { createPitchBookingEventCancelHandler } from "../apps/worker/src/events/pitch-booking-event-cancel.js";
import { closeEndedPitchBookings } from "../apps/worker/src/pitch/pitch-booking-close.js";

const db: PrismaClient = getDatabaseClient();
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;
const STARTS = new Date("2030-03-04T09:00:00Z");
const ENDS = new Date("2030-03-04T10:00:00Z");

async function fixture() {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const users = await Promise.all(Array.from({ length: 4 }, () => db.user.create({ data: {} })));
  const [booker, owner, stranger, player] = users as [
    (typeof users)[0],
    (typeof users)[0],
    (typeof users)[0],
    (typeof users)[0],
  ];
  const place = await db.place.create({
    data: {
      slug: `pitch-link-${suffix}`,
      name: `Pitch Link ${suffix}`,
      address: "1 Link Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: booker.id,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Link fixture",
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
      name: "Link field",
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
      slug: `pitch-link-community-${suffix}`,
      name: "Link Community",
      createdByUserId: booker.id,
      memberships: { create: { userId: booker.id, role: "FOUNDER" } },
    },
  });
  let n = 0;
  async function booking(overrides: { confirmed?: boolean; bookedBy?: string } = {}) {
    n += 1;
    return db.pitchBooking.create({
      data: {
        resourceId: resource.id,
        bookedByUserId: overrides.bookedBy ?? booker.id,
        startsAt: new Date(STARTS.getTime() + n * 86_400_000),
        endsAt: new Date(ENDS.getTime() + n * 86_400_000),
        durationMinutes: 60,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: `0f1c2d3e-4a5b-4c6d-8e7f-00000000000${n}`,
        callbackPhone: "+21620123456",
        confirmedAt: overrides.confirmed === false ? null : new Date("2030-02-01T00:00:00Z"),
      },
    });
  }
  const service = new EventService(
    new PrismaEventRepository(db),
    { requireCoach: async () => undefined },
    { getPublic: async () => undefined, isVerifiedOwner: async () => false } as never,
    new ApprovedPitchReader(new PrismaPitchRepository(db)),
    undefined,
    new PitchBookingPlayReader(new PrismaPitchBookingPlayRepository(db)),
  );
  const input = (b: { id: string; startsAt: Date; endsAt: Date }): EventCreateInput =>
    ({
      communityId: community.id,
      placeId: place.id,
      pitchBookingId: b.id,
      type: "PLAY",
      title: "Friday game",
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      timezone: "Africa/Tunis",
      waitlistEnabled: true,
      entryFeeMinor: 0,
      currency: "TND",
      play: {
        pitchType: "FIVE_A_SIDE",
        skillLevel: "MIXED",
        format: "FIVE_V_FIVE",
        visibility: "OPEN",
      },
    }) as EventCreateInput;
  const lifecycle = new PrismaPitchBookingLifecycleRepository(db, new PrismaAuditWriter(db));
  return {
    booker,
    owner,
    stranger,
    player,
    place,
    booking,
    service,
    input,
    lifecycle,
    async cleanup() {
      const bookings = await db.pitchBooking.findMany({
        where: { resourceId: resource.id },
        select: { id: true },
      });
      const ids = bookings.map((b) => b.id);
      await db.userNotification.deleteMany({
        where: { recipientUserId: { in: users.map((u) => u.id) } },
      });
      await db.outboxEvent.deleteMany({ where: { aggregateId: { in: ids } } });
      await db.event.deleteMany({
        where: {
          OR: [
            { communityId: community.id },
            { pitchBookingId: { in: ids } },
            { placeId: place.id },
          ],
        },
      });
      await db.auditLog.deleteMany({ where: { entityId: { in: ids } } });
      await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.community.delete({ where: { id: community.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    },
  };
}

test("a confirmed reservation opens one game, linked to it; a second is refused", async () => {
  const f = await fixture();
  try {
    const b = await f.booking();
    const created = await f.service.create(f.booker.id, f.input(b));
    const row = await db.event.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(row.pitchBookingId, b.id);
    await assert.rejects(
      f.service.create(f.booker.id, f.input(b)),
      code("PITCH_BOOKING_ALREADY_OPEN"),
    );
  } finally {
    await f.cleanup();
  }
});

test("someone else's, unconfirmed, cancelled or mismatched reservations cannot open a game", async () => {
  const f = await fixture();
  try {
    const own = await f.booking();
    await assert.rejects(
      f.service.create(f.stranger.id, f.input(own)),
      code("PITCH_BOOKING_NOT_PLAYABLE"),
    );
    const unconfirmed = await f.booking({ confirmed: false });
    await assert.rejects(
      f.service.create(f.booker.id, f.input(unconfirmed)),
      code("PITCH_BOOKING_NOT_PLAYABLE"),
    );
    const cancelled = await f.booking();
    await db.pitchBooking.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });
    await assert.rejects(
      f.service.create(f.booker.id, f.input(cancelled)),
      code("PITCH_BOOKING_NOT_PLAYABLE"),
    );
    const mismatch = f.input(own);
    mismatch.startsAt = new Date(own.startsAt.getTime() + 3_600_000).toISOString();
    mismatch.endsAt = new Date(own.endsAt.getTime() + 3_600_000).toISOString();
    await assert.rejects(f.service.create(f.booker.id, mismatch), code("PITCH_BOOKING_MISMATCH"));
  } finally {
    await f.cleanup();
  }
});

test("cancelling the reservation cancels the game once and tells joined players once", async () => {
  const f = await fixture();
  try {
    const b = await f.booking();
    const game = await f.service.create(f.booker.id, f.input(b));
    await db.eventRsvp.create({ data: { eventId: game.id, userId: f.player.id } });
    const outcome = await f.lifecycle.cancel(
      f.booker.id,
      b.id,
      new Date("2030-02-02T00:00:00Z"),
      undefined,
    );
    assert.equal(outcome.kind, "DONE");
    const released = await db.outboxEvent.findMany({
      where: { topic: PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC, aggregateId: b.id },
    });
    assert.equal(released.length, 1);
    const handler = createPitchBookingEventCancelHandler(db);
    const delivery = {
      id: released[0]!.id,
      topic: released[0]!.topic,
      payload: released[0]!.payload,
    };
    await handler(delivery);
    await handler(delivery);
    const cancelledGame = await db.event.findUniqueOrThrow({ where: { id: game.id } });
    assert.equal(cancelledGame.status, "CANCELLED");
    // Same end state as an organiser cancel: the link is released, so there is one cancel semantics.
    assert.equal(cancelledGame.pitchBookingId, null);
    const notes = await db.userNotification.findMany({
      where: { type: "EVENT_CANCELLED_PITCH_BOOKING", contextId: game.id },
    });
    assert.deepEqual(
      notes.map((n) => n.recipientUserId),
      [f.player.id],
    );
  } finally {
    await f.cleanup();
  }
});

test("closing an unconfirmed past reservation cancels its game; a missing game is a no-op", async () => {
  const f = await fixture();
  try {
    const confirmed = await f.booking();
    const game = await f.service.create(f.booker.id, f.input(confirmed));
    await db.pitchBooking.update({ where: { id: confirmed.id }, data: { confirmedAt: null } });
    const lonely = await f.booking({ confirmed: false });
    await closeEndedPitchBookings(db, new Date("2031-01-01T00:00:00Z"));
    const events = await db.outboxEvent.findMany({
      where: {
        topic: PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
        aggregateId: { in: [confirmed.id, lonely.id] },
      },
    });
    assert.equal(events.length, 2);
    const handler = createPitchBookingEventCancelHandler(db);
    for (const e of events) await handler({ id: e.id, topic: e.topic, payload: e.payload });
    assert.equal(
      (await db.event.findUniqueOrThrow({ where: { id: game.id } })).status,
      "CANCELLED",
    );
  } finally {
    await f.cleanup();
  }
});

test("an organiser cancelling the game frees the reservation to open another", async () => {
  const f = await fixture();
  try {
    const b = await f.booking();
    const first = await f.service.create(f.booker.id, f.input(b));
    await new PrismaEventRepository(db).cancel(first.id);
    const second = await f.service.create(f.booker.id, f.input(b));
    assert.notEqual(second.id, first.id);
  } finally {
    await f.cleanup();
  }
});

test("any booker can open a game on their own confirmed reservation without a community", async () => {
  const f = await fixture();
  try {
    const b = await f.booking();
    const created = await f.service.create(f.booker.id, { ...f.input(b), communityId: null });
    const row = await db.event.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(row.communityId, null);
    assert.equal(row.pitchBookingId, b.id);
    assert.equal(row.createdByUserId, f.booker.id);

    const other = await f.booking();
    await assert.rejects(
      f.service.create(f.stranger.id, { ...f.input(other), communityId: null }),
      code("PITCH_BOOKING_NOT_PLAYABLE"),
      "only the booker can open it",
    );
    const independent = await f.service.create(f.booker.id, {
      ...f.input(other),
      communityId: null,
      pitchBookingId: null,
    });
    const independentRow = await db.event.findUniqueOrThrow({ where: { id: independent.id } });
    assert.equal(independentRow.communityId, null);
    assert.equal(independentRow.pitchBookingId, null);
    assert.equal(independentRow.createdByUserId, f.booker.id);
  } finally {
    await f.cleanup();
  }
});

test("releasing a reservation also cancels the Athletes Calendar entry promoted from it", async () => {
  const f = await fixture();
  const entryId = `entry-${Date.now().toString(36)}`;
  try {
    const athletes = await db.athletesCommunity.create({
      data: {
        slug: `promoted-${entryId}`,
        name: "Promoted Athletes",
        sport: "RUNNING",
        createdByUserId: f.booker.id,
      },
    });
    const b = await f.booking();
    await db.athletesCalendarEntry.create({
      data: {
        id: entryId,
        athletesCommunityId: athletes.id,
        title: "Promoted",
        startsAt: STARTS,
        endsAt: ENDS,
        timezone: "Africa/Tunis",
        createdByUserId: f.booker.id,
      },
    });
    const target = await db.pitchBookingShareTarget.create({
      data: {
        bookingId: b.id,
        targetType: "ATHLETES",
        targetId: athletes.id,
        createdByUserId: f.booker.id,
        promotedEntryId: entryId,
      },
    });
    const handler = createPitchBookingEventCancelHandler(db);
    const delivery = {
      id: "outbox-promoted",
      topic: PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
      payload: { bookingId: b.id, cancelledAt: "2030-03-01T00:00:00.000Z" },
    };
    await handler(delivery);
    await handler(delivery);
    const entry = await db.athletesCalendarEntry.findUniqueOrThrow({ where: { id: entryId } });
    assert.equal(entry.cancelledAt?.toISOString(), "2030-03-01T00:00:00.000Z");
    await db.pitchBookingShareTarget.delete({ where: { id: target.id } });
    await db.athletesCalendarEntry.delete({ where: { id: entryId } });
    await db.athletesCommunity.delete({ where: { id: athletes.id } });
  } finally {
    await f.cleanup();
  }
});
