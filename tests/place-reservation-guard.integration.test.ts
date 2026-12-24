import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, lockPitchResourceRow } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { pitchPlaceReservationGuard } from "../apps/api/src/modules/pitch/infrastructure/pitch-place-reservation-guard.persistence.js";

const db = getDatabaseClient();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fixture() {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const customer = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `reservation-guard-${suffix}`,
      name: `Guard ${suffix}`,
      address: "1 Guard Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Guarded Pitch",
          hourlyRateMinor: 1000,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const access: PlatformAdminAccessPort = {
    async isPlatformAdmin() {
      return false;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const service = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db), pitchPlaceReservationGuard),
    access,
    { resolve: async (value) => value },
  );
  let n = 0;
  const book = (data: {
    startsAt: Date;
    endsAt: Date;
    status?: "ACTIVE" | "CANCELLED" | "COMPLETED";
  }) =>
    db.pitchBooking.create({
      data: {
        resourceId: resource.id,
        bookedByUserId: customer.id,
        durationMinutes: 60,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: `${suffix}-${(n += 1)}`,
        ...data,
      },
    });
  const cleanup = async () => {
    const bookers = await db.pitchBooking.findMany({
      where: { resourceId: resource.id },
      select: { bookedByUserId: true },
    });
    const users = [owner.id, admin.id, customer.id, ...bookers.map((b) => b.bookedByUserId)];
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.auditLog.deleteMany({ where: { actorUserId: { in: users } } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  };
  return { owner, place, resource, service, book, cleanup };
}

const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
const venue = { countryCode: "TN", timezone: "Africa/Tunis" } as const;
const isReservationConflict = (error: unknown) =>
  error instanceof AppError &&
  error.statusCode === 409 &&
  error.code === "PLACE_ACTIVE_RESERVATIONS";

test("an unended active reservation blocks time-zone change and archive; ended or cancelled ones do not", async () => {
  const f = await fixture();
  try {
    const future = await f.book({ startsAt: hours(24), endsAt: hours(25) });
    await assert.rejects(
      f.service.updateVenueLocation(f.owner.id, f.place.id, { ...venue, timezone: "Europe/Paris" }),
      isReservationConflict,
    );
    await assert.rejects(f.service.archive(f.owner.id, f.place.id), isReservationConflict);
    // Same zone (country-only or unchanged) is not a time-zone change.
    const same = await f.service.updateVenueLocation(f.owner.id, f.place.id, venue);
    assert.equal(same.timezone, "Africa/Tunis");
    assert.equal(
      (await db.place.findUniqueOrThrow({ where: { id: f.place.id } })).archivedAt,
      null,
    );

    await db.pitchBooking.update({
      where: { id: future.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await f.book({ startsAt: hours(-3), endsAt: hours(-2) });
    const changed = await f.service.updateVenueLocation(f.owner.id, f.place.id, {
      ...venue,
      timezone: "Europe/Paris",
    });
    assert.equal(changed.timezone, "Europe/Paris");
    await f.service.archive(f.owner.id, f.place.id);
    assert.ok((await db.place.findUniqueOrThrow({ where: { id: f.place.id } })).archivedAt);
  } finally {
    await f.cleanup();
  }
});

test("archive waits for an in-flight booking and then refuses; a booking after archive sees the archived Place", async () => {
  const f = await fixture();
  const g = await fixture();
  try {
    // A booking transaction holds the field lock while it commits a future reservation.
    const booking = db.$transaction(async (tx) => {
      await lockPitchResourceRow(tx, f.resource.id);
      await tx.pitchBooking.create({
        data: {
          resourceId: f.resource.id,
          bookedByUserId: (await tx.user.create({ data: {} })).id,
          startsAt: hours(48),
          endsAt: hours(49),
          durationMinutes: 60,
          quotedPriceMinor: 0,
          quotedCurrency: "TND",
          idempotencyKey: `race-${Date.now()}`,
        },
      });
      await sleep(400);
    });
    await sleep(100);
    const archive = f.service.archive(f.owner.id, f.place.id);
    await booking;
    await assert.rejects(archive, isReservationConflict);
    assert.equal(
      (await db.place.findUniqueOrThrow({ where: { id: f.place.id } })).archivedAt,
      null,
    );

    // Reverse order: archive holds the locks first; the late booking reads the archived Place.
    const archiving = g.service.archive(g.owner.id, g.place.id);
    await archiving;
    const row = await db.pitchResource.findFirst({
      where: {
        id: g.resource.id,
        pitchCapability: { place: { moderationStatus: "APPROVED", archivedAt: null } },
      },
    });
    assert.equal(row, null, "booking creation's Place filter excludes the archived venue");
  } finally {
    await f.cleanup();
    await g.cleanup();
  }
});
