import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import {
  hashPitchShareToken,
  PitchBookingShareService,
} from "../apps/api/src/modules/pitch/application/pitch-booking-share.service.js";
import { PrismaPitchBookingShareRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-share.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";

const db = getDatabaseClient();
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;

async function fixture() {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [booker, stranger, admin] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-share-${suffix}`,
      name: `Pitch Share ${suffix}`,
      address: "1 Share Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: booker!.id,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Share fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: admin!.id,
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
  const booking = await db.pitchBooking.create({
    data: {
      resourceId: resource.id,
      bookedByUserId: booker!.id,
      startsAt: new Date("2030-03-04T09:00:00Z"),
      endsAt: new Date("2030-03-04T10:00:00Z"),
      durationMinutes: 60,
      quotedPriceMinor: 0,
      quotedCurrency: "TND",
      idempotencyKey: "0f1c2d3e-4a5b-4c6d-8e7f-000000000001",
      callbackPhone: "+21620123456",
    },
  });
  return {
    booker: booker!,
    stranger: stranger!,
    booking,
    async cleanup() {
      await db.pitchBookingShare.deleteMany({ where: { bookingId: booking.id } });
      await db.auditLog.deleteMany({
        where: {
          entityType: { in: ["PitchBookingShare", "PitchBooking"] },
          actorUserId: booker!.id,
        },
      });
      await db.pitchBooking.delete({ where: { id: booking.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.user.deleteMany({ where: { id: { in: [booker!.id, stranger!.id, admin!.id] } } });
    },
  };
}

const service = (now = "2030-03-01T00:00:00Z") =>
  new PitchBookingShareService(
    new PrismaPitchBookingShareRepository(
      db,
      new PrismaAuditWriter(db),
      new PrismaEventPitchLinkReader(db),
    ),
    () => new Date(now),
  );

test("a share link previews the reservation safely, tracks its live state and can be revoked", async () => {
  const f = await fixture();
  try {
    const shares = service();
    const created = await shares.createShare(f.booker.id, f.booking.id);
    const stored = await db.pitchBookingShare.findMany({ where: { bookingId: f.booking.id } });
    assert.equal(stored.length, 1);
    assert.equal(stored[0]!.tokenHash, hashPitchShareToken(created.token));
    assert.notEqual(stored[0]!.tokenHash, created.token, "only the hash is stored");
    assert.equal(created.path, `/pitch/shared/${created.token}`);

    const pending = await shares.getSharedBooking(created.token);
    assert.equal(pending.state, "AWAITING_CONFIRMATION");
    assert.equal(pending.canJoin, false);
    assert.equal(pending.fieldName, "Share field");
    const text = JSON.stringify(pending);
    assert.doesNotMatch(text, /\+2162|callback|quoted|payment|bookedBy/i);
    assert.equal((await shares.getShareStatus(f.booker.id, f.booking.id)).active, true);

    await db.pitchBooking.update({
      where: { id: f.booking.id },
      data: { confirmedAt: new Date() },
    });
    const confirmed = await shares.getSharedBooking(created.token);
    assert.equal(confirmed.canJoin, true);
    assert.equal(confirmed.playEventId, null, "no game opened yet");

    const game = await db.event.create({
      data: {
        timezone: "Africa/Tunis",
        createdByUserId: f.booker.id,
        type: "PLAY",
        title: "Share game",
        startsAt: f.booking.startsAt,
        pitchBookingId: f.booking.id,
      },
    });
    try {
      assert.equal((await shares.getSharedBooking(created.token)).playEventId, game.id);
      await db.event.update({ where: { id: game.id }, data: { status: "CANCELLED" } });
      assert.equal((await shares.getSharedBooking(created.token)).playEventId, null);
      await db.event.update({ where: { id: game.id }, data: { status: "PUBLISHED" } });
    } finally {
      await db.event.delete({ where: { id: game.id } });
    }

    await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "CANCELLED" } });
    const cancelled = await shares.getSharedBooking(created.token);
    assert.equal(cancelled.state, "CANCELLED");
    assert.equal(cancelled.canJoin, false);
    await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "ACTIVE" } });

    await shares.revokeShare(f.booker.id, f.booking.id);
    await shares.revokeShare(f.booker.id, f.booking.id);
    await assert.rejects(shares.getSharedBooking(created.token), code("PITCH_SHARE_NOT_FOUND"));
    assert.equal((await shares.getShareStatus(f.booker.id, f.booking.id)).active, false);
  } finally {
    await f.cleanup();
  }
});

test("creating a new share revokes the previous link and unknown tokens are not found", async () => {
  const f = await fixture();
  try {
    const shares = service();
    const first = await shares.createShare(f.booker.id, f.booking.id);
    const second = await shares.createShare(f.booker.id, f.booking.id);
    await assert.rejects(shares.getSharedBooking(first.token), code("PITCH_SHARE_NOT_FOUND"));
    assert.equal(
      (await shares.getSharedBooking(second.token)).placeName.startsWith("Pitch Share"),
      true,
    );
    await assert.rejects(shares.getSharedBooking("x".repeat(43)), code("PITCH_SHARE_NOT_FOUND"));
    assert.equal(
      await db.pitchBookingShare.count({ where: { bookingId: f.booking.id, revokedAt: null } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test("only the booker may share, revoke or inspect a reservation's share, and not a cancelled one", async () => {
  const f = await fixture();
  try {
    const shares = service();
    await assert.rejects(
      shares.createShare(f.stranger.id, f.booking.id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      shares.revokeShare(f.stranger.id, f.booking.id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      shares.getShareStatus(f.stranger.id, f.booking.id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "CANCELLED" } });
    await assert.rejects(
      shares.createShare(f.booker.id, f.booking.id),
      code("PITCH_BOOKING_NOT_SHAREABLE"),
    );
  } finally {
    await f.cleanup();
  }
});
