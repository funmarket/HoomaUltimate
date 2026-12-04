import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import { PrismaPitchCalendarRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-calendar.repository.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaPitchSearchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-search.repository.js";

const db = getDatabaseClient();

test("Pitch calendar is owner-authorized and reflects opening hours bookings and blocks", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, verifier, customer, unrelated] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-calendar-${suffix}`,
      name: `Pitch Calendar ${suffix}`,
      address: "1 Calendar Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      city: "Tunis",
      houma: "Centre",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: verifier.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Calendar fixture",
          hourlyRateMinor: 10_000,
          currency: "TND",
          reviewedByUserId: verifier.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resourceId = `zz-calendar-${suffix}`;
  const resource = await db.pitchResource.create({
    data: {
      id: resourceId,
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Calendar field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 10_000,
      currency: "TND",
      schedules: {
        create: [
          { weekday: "MONDAY", startMinute: 600, endMinute: 780 },
          { weekday: "TUESDAY", startMinute: 600, endMinute: 660 },
        ],
      },
      rateRules: {
        create: [
          { weekday: "MONDAY", startMinute: 720, endMinute: 780, priceMinor: 18_000 },
          { weekday: "TUESDAY", startMinute: 600, endMinute: 660, priceMinor: 0 },
        ],
      },
    },
  });
  await db.pitchResource.createMany({
    data: Array.from({ length: 101 }, (_, index) => ({
      id: `00-calendar-${String(index).padStart(3, "0")}-${suffix}`,
      pitchCapabilityId: place.capabilities[0]!.id,
      name: `Pagination field ${index + 1}`,
      format: "FIVE_V_FIVE" as const,
      surfaceType: "ARTIFICIAL_TURF" as const,
      environment: "OUTDOOR" as const,
      slotDurationMinutes: 60,
      baseRateMinor: 10_000,
      currency: "TND",
    })),
  });
  const booking = await db.pitchBooking.create({
    data: {
      resourceId: resource.id,
      bookedByUserId: customer.id,
      startsAt: new Date("2032-03-01T09:00:00.000Z"),
      endsAt: new Date("2032-03-01T10:00:00.000Z"),
      durationMinutes: 60,
      quotedPriceMinor: 10_000,
      quotedCurrency: "TND",
      paymentMethod: "CASH",
      paymentStatus: "UNPAID",
      idempotencyKey: `ec8b321a-8212-4a6f-8f1d-${suffix.padEnd(12, "0").slice(0, 12)}`,
      status: "ACTIVE",
    },
  });
  const block = await db.pitchScheduleBlock.create({
    data: {
      resourceId: resource.id,
      startsAt: new Date("2032-03-01T10:00:00.000Z"),
      endsAt: new Date("2032-03-01T11:00:00.000Z"),
      reason: "MAINTENANCE",
    },
  });
  const service = new PitchCalendarService(new PrismaPitchCalendarRepository(db));
  const search = new PitchSearchService(new PrismaPitchSearchRepository(db));
  const bookings = new PitchBookingService(
    new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
  );

  try {
    const month = await service.getMonth(owner.id, place.id, resource.id, { month: "2032-03" });
    const monday = month.days.find((day) => day.date === "2032-03-01");
    assert.deepEqual(monday, {
      date: "2032-03-01",
      availableCount: 1,
      reservedCount: 1,
      reservedUnpaidCount: 1,
      reservedPaidCount: 0,
      confirmedFreeCount: 0,
      completedCount: 0,
      blockedCount: 1,
      closed: false,
    });
    const day = await service.getDay(owner.id, place.id, resource.id, { date: "2032-03-01" });
    assert.deepEqual(
      day.slots.map((slot) => slot.status),
      ["RESERVED", "BLOCKED", "AVAILABLE"],
    );
    const reserved = day.slots.find((slot) => slot.status === "RESERVED");
    assert.equal(reserved?.status === "RESERVED" ? reserved.bookingId : null, booking.id);
    const blocked = day.slots.find((slot) => slot.status === "BLOCKED");
    assert.equal(blocked?.status === "BLOCKED" ? blocked.blockId : null, block.id);
    assert.equal(reserved?.status === "RESERVED" ? reserved.paymentStatus : null, "UNPAID");
    const available = day.slots.find((slot) => slot.status === "AVAILABLE");
    assert.deepEqual(
      available?.status === "AVAILABLE"
        ? {
            hourlyRateMinor: available.hourlyRateMinor,
            slotPriceMinor: available.slotPriceMinor,
            currency: available.currency,
          }
        : null,
      { hourlyRateMinor: 18_000, slotPriceMinor: 18_000, currency: "TND" },
    );
    const publicMonth = await service.getPublicMonth(place.id, resource.id, { month: "2032-03" });
    assert.deepEqual(
      publicMonth.days.find((day) => day.date === "2032-03-01"),
      {
        date: "2032-03-01",
        status: "AVAILABLE",
        availableCount: 1,
      },
    );
    assert.equal(JSON.stringify(publicMonth).includes(booking.id), false);
    assert.equal(JSON.stringify(publicMonth).includes("UNPAID"), false);
    assert.equal(JSON.stringify(publicMonth).includes("MAINTENANCE"), false);
    const publicDay = await service.getPublicDay(place.id, resource.id, { date: "2032-03-01" });
    assert.deepEqual(
      publicDay.slots.map((slot) => slot.status),
      ["OCCUPIED", "BLOCKED", "AVAILABLE"],
    );
    const publicAvailable = publicDay.slots.find((slot) => slot.status === "AVAILABLE");
    assert.deepEqual(
      publicAvailable?.status === "AVAILABLE"
        ? {
            startsAt: publicAvailable.startsAt,
            hourlyRateMinor: publicAvailable.hourlyRateMinor,
            slotPriceMinor: publicAvailable.slotPriceMinor,
            currency: publicAvailable.currency,
          }
        : null,
      {
        startsAt: "2032-03-01T11:00:00.000Z",
        hourlyRateMinor: 18_000,
        slotPriceMinor: 18_000,
        currency: "TND",
      },
    );
    const publicDayJson = JSON.stringify(publicDay);
    assert.equal(publicDayJson.includes(booking.id), false);
    assert.equal(publicDayJson.includes(block.id), false);
    assert.equal(publicDayJson.includes("UNPAID"), false);
    assert.equal(publicDayJson.includes("MAINTENANCE"), false);

    const searchResult = await search.search({
      placeId: place.id,
      resourceId: resource.id,
      date: "2032-03-01",
      limit: 100,
    });
    assert.equal(searchResult.items.length, 1);
    assert.equal(searchResult.items[0]?.startsAt, "2032-03-01T11:00:00.000Z");
    assert.equal(searchResult.items[0]?.hourlyRateMinor, 18_000);
    const firstSearchPage = await search.search({
      placeId: place.id,
      date: "2032-03-01",
      limit: 100,
    });
    assert.equal(
      firstSearchPage.items.some((slot) => slot.resourceId === resource.id),
      false,
    );
    assert.ok(firstSearchPage.nextCursor);
    const quote = await bookings.getQuote(place.id, resource.id, {
      startsAt: "2032-03-01T11:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(
      quote.amountMinor,
      publicAvailable?.status === "AVAILABLE" ? publicAvailable.slotPriceMinor : -1,
    );
    const freeSearch = await search.search({
      placeId: place.id,
      resourceId: resource.id,
      date: "2032-03-02",
      limit: 100,
    });
    assert.equal(freeSearch.items.length, 1);
    assert.equal(freeSearch.items[0]?.hourlyRateMinor, 0);
    const freeQuote = await bookings.getQuote(place.id, resource.id, {
      startsAt: "2032-03-02T09:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(freeQuote.amountMinor, 0);
    const freeOwnerDay = await service.getDay(owner.id, place.id, resource.id, {
      date: "2032-03-02",
    });
    assert.equal(
      freeOwnerDay.slots.some(
        (slot) => slot.status === "AVAILABLE" && slot.slotPriceMinor === freeQuote.amountMinor,
      ),
      true,
    );
    await assert.rejects(
      service.getMonth(unrelated.id, place.id, resource.id, { month: "2032-03" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_CALENDAR_NOT_FOUND",
    );
    await assert.rejects(
      service.getMonth(customer.id, place.id, resource.id, { month: "2032-03" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_CALENDAR_NOT_FOUND",
    );
  } finally {
    await db.pitchScheduleBlock.deleteMany({ where: { id: block.id } });
    await db.pitchBooking.deleteMany({ where: { id: booking.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.deleteMany({ where: { pitchCapabilityId: place.capabilities[0]!.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, verifier.id, customer.id, unrelated.id] } },
    });
  }
});
