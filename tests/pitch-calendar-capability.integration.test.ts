import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import { PrismaPitchCalendarRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-calendar.repository.js";

const db = getDatabaseClient();

test("Pitch calendars require the Pitch capability even on a venue with both capabilities", async () => {
  const owner = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-calendar-capability-${crypto.randomUUID()}`,
      name: "Calendar capability venue",
      address: "Test address",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: owner.id } },
      capabilities: {
        create: [
          { kind: "PITCH", status: "APPROVED", hourlyRateMinor: 30000, currency: "TND" },
          { kind: "STADIUM", status: "APPROVED" },
        ],
      },
    },
    include: { capabilities: true },
  });

  try {
    const field = {
      name: "Calendar test field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 30000,
      currency: "TND",
      schedules: { create: { weekday: "TUESDAY", startMinute: 600, endMinute: 720 } },
    } as const;
    const pitch = place.capabilities.find(({ kind }) => kind === "PITCH")!;
    const stadium = place.capabilities.find(({ kind }) => kind === "STADIUM")!;
    const canonical = await db.pitchResource.create({
      data: { ...field, pitchCapabilityId: pitch.id },
    });
    // Intentionally seed an incompatible association: the PostgreSQL foreign key covers
    // capability identity but not its kind. The canonical resource writer cannot create it.
    const incompatible = await db.pitchResource.create({
      data: { ...field, pitchCapabilityId: stadium.id },
    });
    const calendar = new PitchCalendarService(
      new PrismaPitchCalendarRepository(db),
      () => new Date("2030-06-01T00:00:00Z"),
    );
    const day = { date: "2030-06-11" };
    const month = { month: "2030-06" };
    const range = { from: day.date, days: 1 };
    const feed = await calendar.getPublicAvailability(place.id, canonical.id, range);
    assert.equal(feed.days[0]!.slots.length, 2);
    assert.equal(
      (await calendar.getDay(owner.id, place.id, canonical.id, day)).resourceId,
      canonical.id,
    );

    const notFound = { statusCode: 404, code: "PITCH_CALENDAR_NOT_FOUND" };
    await assert.rejects(
      calendar.getPublicAvailability(place.id, incompatible.id, range),
      notFound,
    );
    await assert.rejects(calendar.getPublicDay(place.id, incompatible.id, day), notFound);
    await assert.rejects(calendar.getPublicMonth(place.id, incompatible.id, month), notFound);
    await assert.rejects(calendar.getDay(owner.id, place.id, incompatible.id, day), notFound);
    await assert.rejects(calendar.getMonth(owner.id, place.id, incompatible.id, month), notFound);
  } finally {
    const resources = { pitchCapability: { placeId: place.id } };
    await db.pitchResourceSchedule.deleteMany({ where: { resource: resources } });
    await db.pitchResource.deleteMany({ where: resources });
    await db.place.delete({ where: { id: place.id } });
    await db.user.delete({ where: { id: owner.id } });
  }
});
