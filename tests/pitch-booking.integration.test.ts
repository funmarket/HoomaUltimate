import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import { PrismaPitchSearchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-search.repository.js";
import { pitchAvailabilitySearchQuerySchema } from "@hooma/contracts/pitch";

const db = getDatabaseClient();

test("Pitch booking is atomic, idempotent, audited, and removes confirmed zero-price slots from search", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, admin, firstBooker, secondBooker] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-booking-${suffix}`,
      name: `Pitch Booking ${suffix}`,
      address: "10 Booking Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      city: "Tunis",
      houma: "Centre",
      latitude: 36.8,
      longitude: 10.18,
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Booking integration fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const capabilityId = place.capabilities[0]!.id;
  const freeResource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: capabilityId,
      name: "Free field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  const paidResource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: capabilityId,
      name: "Paid field",
      format: "FIVE_V_FIVE",
      surfaceType: "NATURAL_GRASS",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 1000,
      currency: "TND",
    },
  });
  const independentResource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: capabilityId,
      name: "Independent free field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  const service = new PitchBookingService(
    new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
    () => new Date("2030-03-01T00:00:00Z"),
  );
  const bookedAt = "2030-03-04T09:00:00.000Z"; // 10:00 venue-local, Monday.
  const firstKey = "da4aac4d-7edb-4c5f-81ac-faf50e41f7e1";
  const secondKey = "fc0c0500-581a-4e19-8ef4-2cbb3c3571c2";

  try {
    await Promise.all(
      [freeResource, paidResource, independentResource].map((resource) =>
        db.pitchResourceSchedule.create({
          data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 600, endMinute: 780 },
        }),
      ),
    );
    const races = await Promise.allSettled([
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: firstKey,
      }),
      service.createBooking(secondBooker.id, place.id, freeResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: secondKey,
      }),
    ]);
    const createdResult = races.find(
      (result) => result.status === "fulfilled" && result.value.kind === "CREATED",
    );
    assert.ok(
      createdResult &&
        createdResult.status === "fulfilled" &&
        createdResult.value.kind === "CREATED",
    );
    assert.equal(
      races.filter((result) => result.status === "fulfilled" && result.value.kind === "CREATED")
        .length,
      1,
    );
    const rejected = races.find((result) => result.status === "rejected");
    assert.ok(rejected && rejected.status === "rejected");
    assert.equal(rejected.reason.code, "PITCH_SLOT_UNAVAILABLE");
    const created = createdResult.value;

    const winnerIsFirstBooker = races[0]!.status === "fulfilled";
    const winnerUserId = winnerIsFirstBooker ? firstBooker.id : secondBooker.id;
    const winnerKey = winnerIsFirstBooker ? firstKey : secondKey;
    const replay = await service.createBooking(winnerUserId, place.id, freeResource.id, {
      startsAt: bookedAt,
      durationMinutes: 60,
      idempotencyKey: winnerKey,
    });
    assert.equal(replay.kind, "IDEMPOTENT");
    if (replay.kind === "IDEMPOTENT") assert.equal(replay.booking.id, created.booking.id);
    assert.equal(await db.pitchBooking.count({ where: { resourceId: freeResource.id } }), 1);
    assert.equal(
      await db.auditLog.count({
        where: {
          entityType: "PitchBooking",
          entityId: created.booking.id,
          action: "PITCH_BOOKING_CREATED",
        },
      }),
      1,
    );

    await assert.rejects(
      service.createBooking(winnerUserId, place.id, freeResource.id, {
        startsAt: "2030-03-04T10:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: winnerKey,
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_IDEMPOTENCY_KEY_REUSED",
    );
    const adjacent = await service.createBooking(firstBooker.id, place.id, freeResource.id, {
      startsAt: "2030-03-04T10:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "25c1b1a3-d188-45f0-aabc-84e52d2a1191",
    });
    assert.equal(adjacent.kind, "CREATED");
    const independent = await service.createBooking(
      secondBooker.id,
      place.id,
      independentResource.id,
      {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: "3a79a552-822a-4796-bac3-6e7a4371d489",
      },
    );
    assert.equal(independent.kind, "CREATED");

    const paid = await service.createBooking(firstBooker.id, place.id, paidResource.id, {
      startsAt: "2030-03-04T10:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "44fc8c00-b664-4e59-a565-2dc005104a81",
    });
    assert.equal(paid.kind, "PAYMENTS_UNAVAILABLE");
    assert.equal(await db.pitchBooking.count({ where: { resourceId: paidResource.id } }), 0);

    const unchangedQuote = await service.getQuote(place.id, independentResource.id, {
      startsAt: "2030-03-04T11:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(unchangedQuote.amountMinor, 0);
    await db.pitchResource.update({
      where: { id: independentResource.id },
      data: { baseRateMinor: 3000 },
    });
    const currentQuote = await service.getQuote(place.id, independentResource.id, {
      startsAt: "2030-03-04T11:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(currentQuote.amountMinor, 3000);
    const repricedBooking = await service.createBooking(
      firstBooker.id,
      place.id,
      independentResource.id,
      {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "ea7a98cb-677d-4f0d-8a53-6dd7712c810d",
      },
    );
    assert.equal(repricedBooking.kind, "PAYMENTS_UNAVAILABLE");
    assert.equal(await db.pitchBooking.count({ where: { resourceId: independentResource.id } }), 1);
    const savedQuote = await db.pitchBooking.findFirstOrThrow({
      where: { id: independent.booking.id },
    });
    assert.equal(
      savedQuote.quotedPriceMinor,
      0,
      "later rates do not rewrite an existing quote snapshot",
    );

    const availability = await new PitchSearchService(new PrismaPitchSearchRepository(db)).search(
      pitchAvailabilitySearchQuerySchema.parse({ date: "2030-03-04", city: "Tunis" }),
    );
    assert.equal(
      availability.items.some(
        (slot) => slot.resourceId === freeResource.id && slot.startsAt === bookedAt,
      ),
      false,
    );

    await db.placeCapability.update({ where: { id: capabilityId }, data: { status: "PENDING" } });
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "40707048-0411-4d3f-ac8a-43314e5ad859",
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_RESOURCE_NOT_FOUND",
    );
  } finally {
    await db.auditLog.deleteMany({
      where: { actorUserId: { in: [firstBooker.id, secondBooker.id] } },
    });
    await db.pitchBooking.deleteMany({
      where: { resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] } },
    });
    await db.pitchScheduleBlock.deleteMany({
      where: { resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] } },
    });
    await db.pitchRateRule.deleteMany({
      where: { resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] } },
    });
    await db.pitchResourceSchedule.deleteMany({
      where: { resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] } },
    });
    await db.pitchResource.deleteMany({
      where: { id: { in: [freeResource.id, paidResource.id, independentResource.id] } },
    });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, admin.id, firstBooker.id, secondBooker.id] } },
    });
  }
});
