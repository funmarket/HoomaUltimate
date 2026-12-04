import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";

const db = getDatabaseClient();

test("Pitch booking requires explicit acceptance of the current server quote", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, reviewer, customer] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-stale-quote-${suffix}`,
      name: `Pitch Stale Quote ${suffix}`,
      address: "1 Quote Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: reviewer.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Stale quote integration fixture",
          hourlyRateMinor: 1000,
          currency: "TND",
          reviewedByUserId: reviewer.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Quote test field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 1000,
      currency: "TND",
    },
  });
  const service = new PitchBookingService(
    new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
    () => new Date("2030-03-01T00:00:00.000Z"),
  );
  const at = (hour: number) => `2030-03-04T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const keys = [
    "3af2ee1d-b008-4efc-8ec5-0a4fd3fb8e41",
    "6a0b88a0-102d-4a44-b5d3-97ac50b73591",
    "f3fca778-78c8-4de1-8c91-96d1c6d6038a",
    "ca858639-b526-4bc0-b4cb-9e7c8d79d6b5",
    "90672bd4-6687-4260-a34d-f68ec2a3796a",
    "bd19bc99-0be4-4da4-a350-7d564688478a",
    "2df4e486-9894-4e4c-a27e-22d4ef0f2b07",
  ];
  await db.pitchResourceSchedule.create({
    data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 600, endMinute: 1200 },
  });

  async function expectNoCommitOnPriceChange(input: {
    readonly startsAt: string;
    readonly durationMinutes: number;
    readonly idempotencyKey: string;
    readonly paymentMethod?: "CASH" | "PAY_BY_PHONE";
    readonly expectedAmountMinor?: number;
    readonly expectedCurrency?: "TND" | "EUR" | "USD";
  }) {
    const before = {
      bookings: await db.pitchBooking.count({ where: { resourceId: resource.id } }),
      audits: await db.auditLog.count({
        where: { actorUserId: customer.id, action: "PITCH_BOOKING_CREATED" },
      }),
      notifications: await db.userNotification.count({
        where: { recipientUserId: customer.id, contextType: "PITCH_BOOKING" },
      }),
      outbox: await db.outboxEvent.count({ where: { aggregateType: "PitchBooking" } }),
    };
    await assert.rejects(
      service.createBooking(customer.id, place.id, resource.id, input),
      (error: unknown) =>
        error instanceof PitchBookingError && error.code === "PITCH_BOOKING_PRICE_CHANGED",
    );
    assert.deepEqual(
      {
        bookings: await db.pitchBooking.count({ where: { resourceId: resource.id } }),
        audits: await db.auditLog.count({
          where: { actorUserId: customer.id, action: "PITCH_BOOKING_CREATED" },
        }),
        notifications: await db.userNotification.count({
          where: { recipientUserId: customer.id, contextType: "PITCH_BOOKING" },
        }),
        outbox: await db.outboxEvent.count({ where: { aggregateType: "PitchBooking" } }),
      },
      before,
      "price-change rejection must leave booking, audit, notification, and outbox state unchanged",
    );
  }

  try {
    const unchangedQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(9),
      durationMinutes: 60,
    });
    const unchanged = await service.createBooking(customer.id, place.id, resource.id, {
      startsAt: at(9),
      durationMinutes: 60,
      idempotencyKey: keys[0]!,
      paymentMethod: "CASH",
      expectedAmountMinor: unchangedQuote.amountMinor,
      expectedCurrency: unchangedQuote.currency,
    });
    assert.equal(unchanged.kind, "CREATED");
    if (unchanged.kind === "CREATED") assert.equal(unchanged.booking.quotedPriceMinor, 1000);

    const increaseQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(10),
      durationMinutes: 60,
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { baseRateMinor: 2000 } });
    await expectNoCommitOnPriceChange({
      startsAt: at(10),
      durationMinutes: 60,
      idempotencyKey: keys[1]!,
      paymentMethod: "CASH",
      expectedAmountMinor: increaseQuote.amountMinor,
      expectedCurrency: increaseQuote.currency,
    });
    const increasedQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(10),
      durationMinutes: 60,
    });
    assert.equal(increasedQuote.amountMinor, 2000);
    const acceptedIncrease = await service.createBooking(customer.id, place.id, resource.id, {
      startsAt: at(10),
      durationMinutes: 60,
      idempotencyKey: keys[2]!,
      paymentMethod: "CASH",
      expectedAmountMinor: increasedQuote.amountMinor,
      expectedCurrency: increasedQuote.currency,
    });
    assert.equal(acceptedIncrease.kind, "CREATED");
    if (acceptedIncrease.kind === "CREATED")
      assert.equal(acceptedIncrease.booking.quotedPriceMinor, 2000);

    const decreaseQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(11),
      durationMinutes: 60,
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { baseRateMinor: 1500 } });
    await expectNoCommitOnPriceChange({
      startsAt: at(11),
      durationMinutes: 60,
      idempotencyKey: keys[3]!,
      paymentMethod: "PAY_BY_PHONE",
      expectedAmountMinor: decreaseQuote.amountMinor,
      expectedCurrency: decreaseQuote.currency,
    });

    await db.pitchResource.update({ where: { id: resource.id }, data: { baseRateMinor: 0 } });
    const freeQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(12),
      durationMinutes: 60,
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { baseRateMinor: 500 } });
    await expectNoCommitOnPriceChange({
      startsAt: at(12),
      durationMinutes: 60,
      idempotencyKey: keys[4]!,
      expectedAmountMinor: freeQuote.amountMinor,
      expectedCurrency: freeQuote.currency,
    });
    const paidQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(12),
      durationMinutes: 60,
    });
    const acceptedFreeToPaid = await service.createBooking(customer.id, place.id, resource.id, {
      startsAt: at(12),
      durationMinutes: 60,
      idempotencyKey: keys[5]!,
      paymentMethod: "PAY_BY_PHONE",
      expectedAmountMinor: paidQuote.amountMinor,
      expectedCurrency: paidQuote.currency,
    });
    assert.equal(acceptedFreeToPaid.kind, "CREATED");
    if (acceptedFreeToPaid.kind === "CREATED")
      assert.equal(acceptedFreeToPaid.booking.paymentMethod, "PAY_BY_PHONE");

    const paidQuoteForFreeChange = await service.getQuote(place.id, resource.id, {
      startsAt: at(13),
      durationMinutes: 60,
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { baseRateMinor: 0 } });
    await expectNoCommitOnPriceChange({
      startsAt: at(13),
      durationMinutes: 60,
      idempotencyKey: keys[6]!,
      paymentMethod: "CASH",
      expectedAmountMinor: paidQuoteForFreeChange.amountMinor,
      expectedCurrency: paidQuoteForFreeChange.currency,
    });

    await db.pitchResource.update({
      where: { id: resource.id },
      data: { baseRateMinor: 1000, currency: "TND" },
    });
    const currencyQuote = await service.getQuote(place.id, resource.id, {
      startsAt: at(14),
      durationMinutes: 60,
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { currency: "EUR" } });
    await expectNoCommitOnPriceChange({
      startsAt: at(14),
      durationMinutes: 60,
      idempotencyKey: "6cdbefdc-e419-42ca-921a-8601b504a928",
      paymentMethod: "CASH",
      expectedAmountMinor: currencyQuote.amountMinor,
      expectedCurrency: currencyQuote.currency,
    });

    await db.pitchResource.update({
      where: { id: resource.id },
      data: { baseRateMinor: 9000, currency: "USD" },
    });
    const replay = await service.createBooking(customer.id, place.id, resource.id, {
      startsAt: at(9),
      durationMinutes: 60,
      idempotencyKey: keys[0]!,
      paymentMethod: "CASH",
      expectedAmountMinor: unchangedQuote.amountMinor,
      expectedCurrency: unchangedQuote.currency,
    });
    assert.equal(replay.kind, "IDEMPOTENT");
    if (replay.kind === "IDEMPOTENT") assert.equal(replay.booking.id, unchanged.booking.id);

    for (const changed of [
      {
        expectedAmountMinor: unchangedQuote.amountMinor + 1,
        expectedCurrency: unchangedQuote.currency,
      },
      { expectedAmountMinor: unchangedQuote.amountMinor, expectedCurrency: "EUR" as const },
    ]) {
      await assert.rejects(
        service.createBooking(customer.id, place.id, resource.id, {
          startsAt: at(9),
          durationMinutes: 60,
          idempotencyKey: keys[0]!,
          paymentMethod: "CASH",
          ...changed,
        }),
        (error) =>
          error instanceof PitchBookingError && error.code === "PITCH_IDEMPOTENCY_KEY_REUSED",
      );
    }

    await db.pitchResourceSchedule.create({
      data: { resourceId: resource.id, weekday: "SUNDAY", startMinute: 0, endMinute: 240 },
    });
    await db.place.update({ where: { id: place.id }, data: { timezone: "UTC" } });
    const startsAt = "2030-10-27T00:00:00.000Z";
    const original = await service.getQuote(place.id, resource.id, {
      startsAt,
      durationMinutes: 60,
    });
    const request = {
      startsAt,
      durationMinutes: 60,
      idempotencyKey: crypto.randomUUID(),
      paymentMethod: "PAY_BY_PHONE" as const,
      expectedAmountMinor: original.amountMinor,
      expectedCurrency: original.currency,
      expectedSession: { endsAt: original.endsAt, timeZone: original.timeZone },
    };
    await db.place.update({ where: { id: place.id }, data: { timezone: "Europe/Paris" } });
    const revised = await service.getQuote(place.id, resource.id, request);
    assert.equal(revised.amountMinor, original.amountMinor);
    assert.notEqual(revised.endsAt, original.endsAt);
    await assert.rejects(
      service.createBooking(customer.id, place.id, resource.id, request),
      (error: unknown) =>
        error instanceof PitchBookingError && error.code === "PITCH_SLOT_UNAVAILABLE",
    );
    assert.equal(
      await db.pitchBooking.count({ where: { idempotencyKey: request.idempotencyKey } }),
      0,
    );

    await db.place.update({ where: { id: place.id }, data: { timezone: "UTC" } });
    await db.pitchResource.update({
      where: { id: resource.id },
      data: { slotDurationMinutes: 30 },
    });
    assert.equal((await service.getQuote(place.id, resource.id, request)).endsAt, original.endsAt);
    await assert.rejects(
      service.createBooking(customer.id, place.id, resource.id, request),
      (error: unknown) =>
        error instanceof PitchBookingError && error.code === "PITCH_SLOT_UNAVAILABLE",
    );
    await db.pitchResource.update({
      where: { id: resource.id },
      data: { slotDurationMinutes: 60 },
    });
    const committed = await service.createBooking(customer.id, place.id, resource.id, request);
    assert.equal(committed.booking.endsAt, original.endsAt);
    await db.place.update({ where: { id: place.id }, data: { timezone: "Europe/Paris" } });
    const recovered = await service.createBooking(customer.id, place.id, resource.id, request);
    assert.equal(recovered.kind, "IDEMPOTENT");
    assert.equal(recovered.booking.id, committed.booking.id);

    await db.pitchBooking.updateMany({
      where: { resourceId: resource.id },
      data: { status: "COMPLETED" },
    });
    await db.pitchResource.update({ where: { id: resource.id }, data: { archivedAt: new Date() } });
    const recoveredAfterArchive = await service.createBooking(
      customer.id,
      place.id,
      resource.id,
      request,
    );
    assert.equal(recoveredAfterArchive.kind, "IDEMPOTENT");
    assert.equal(recoveredAfterArchive.booking.id, committed.booking.id);
    assert.equal(recoveredAfterArchive.booking.status, "COMPLETED");
    await assert.rejects(
      service.createBooking(customer.id, place.id, resource.id, {
        ...request,
        idempotencyKey: crypto.randomUUID(),
      }),
      (error) => error instanceof PitchBookingError && error.code === "PITCH_RESOURCE_NOT_FOUND",
    );
  } finally {
    const bookings = await db.pitchBooking.findMany({
      where: { resourceId: resource.id },
      select: { id: true },
    });
    const bookingIds = bookings.map(({ id }) => id);
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: [owner.id, customer.id] } },
          { entityType: "PitchBooking", entityId: { in: bookingIds } },
        ],
      },
    });
    await db.userNotification.deleteMany({ where: { recipientUserId: customer.id } });
    await db.outboxEvent.deleteMany({ where: { aggregateId: { in: bookingIds } } });
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, reviewer.id, customer.id] } } });
  }
});
