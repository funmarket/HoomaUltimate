import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { pitchAvailabilitySearchQuerySchema } from "@hooma/contracts/pitch";
import { PrismaPitchSearchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-search.repository.js";
import { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";

const db = getDatabaseClient();

test("public Pitch availability reads approved resources, schedules, blocks, and operational rates from PostgreSQL", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-search-${suffix}`,
      name: `Pitch Search ${suffix}`,
      address: "10 Search Road",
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
          summary: "Public availability integration fixture",
          hourlyRateMinor: 10_000,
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
      name: "Search field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: true,
      slotDurationMinutes: 60,
      baseRateMinor: 10_000,
      currency: "TND",
    },
  });
  try {
    await db.pitchResourceSchedule.create({
      data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 540, endMinute: 720 },
    });
    await db.pitchRateRule.create({
      data: {
        resourceId: resource.id,
        weekday: "MONDAY",
        startMinute: 600,
        endMinute: 660,
        priceMinor: 15_000,
      },
    });
    await db.pitchScheduleBlock.create({
      data: {
        resourceId: resource.id,
        startsAt: new Date("2030-03-04T10:00:00.000Z"),
        endsAt: new Date("2030-03-04T11:00:00.000Z"),
        reason: "MAINTENANCE",
      },
    });

    const service = new PitchSearchService(new PrismaPitchSearchRepository(db));
    const query = pitchAvailabilitySearchQuerySchema.parse({
      date: "2030-03-04",
      source: "OWNER",
      city: "tuni",
      houma: "cent",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      fromTime: "09:00",
      toTime: "12:00",
      lat: "36.8",
      lng: "10.18",
      radiusKm: "5",
      limit: "5",
    });
    const result = await service.search(query);
    assert.deepEqual(
      result.items.map(({ resourceId, localStart, hourlyRateMinor, timeZone }) => ({
        resourceId,
        localStart,
        hourlyRateMinor,
        timeZone,
      })),
      [
        {
          resourceId: resource.id,
          localStart: "09:00",
          hourlyRateMinor: 10_000,
          timeZone: "Africa/Tunis",
        },
        {
          resourceId: resource.id,
          localStart: "10:00",
          hourlyRateMinor: 15_000,
          timeZone: "Africa/Tunis",
        },
      ],
    );

    const exactPlace = await service.search(
      pitchAvailabilitySearchQuerySchema.parse({ date: "2030-03-04", placeId: place.id }),
    );
    assert.deepEqual(
      exactPlace.items.map(({ resourceId }) => resourceId),
      [resource.id, resource.id],
    );

    const differentPlace = await service.search(
      pitchAvailabilitySearchQuerySchema.parse({ date: "2030-03-04", placeId: "another-place" }),
    );
    assert.deepEqual(differentPlace.items, []);

    const outsideRadius = await service.search(
      pitchAvailabilitySearchQuerySchema.parse({
        date: "2030-03-04",
        lat: "0",
        lng: "0",
        radiusKm: "1",
      }),
    );
    assert.deepEqual(outsideRadius.items, []);
  } finally {
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});

test("Pitch search classification follows active Places ownership while preserving submission provenance", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const publisher = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-source-${suffix}`,
      name: `Pitch Source ${suffix}`,
      address: "10 Provenance Road",
      city: `Source-${suffix}`,
      countryCode: "TN",
      timezone: "Africa/Tunis",
      submissionOrigin: "FANHUB",
      suggestedByUserId: publisher.id,
      moderationStatus: "APPROVED",
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          hourlyRateMinor: 5000,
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
      name: "Provenance field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: false,
      slotDurationMinutes: 60,
      baseRateMinor: 5000,
      currency: "TND",
    },
  });
  try {
    await db.pitchResourceSchedule.create({
      data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 540, endMinute: 600 },
    });
    const service = new PitchSearchService(new PrismaPitchSearchRepository(db));
    const query = (source: "OWNER" | "FANHUB") =>
      pitchAvailabilitySearchQuerySchema.parse({
        date: "2030-03-04",
        placeId: place.id,
        source,
      });

    const directory = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
    const byOrigin = (submissionOrigin: "OWNER" | "FANHUB") =>
      pitchAvailabilitySearchQuerySchema.parse({
        date: "2030-03-04",
        placeId: place.id,
        submissionOrigin,
        q: place.name,
      });
    const beforeApproval = await service.search(query("FANHUB"));
    assert.equal(beforeApproval.items[0]?.place.directorySource, "FANHUB");
    assert.equal(beforeApproval.items[0]?.place.hasActiveVerifiedOwnership, false);
    assert.deepEqual((await service.search(query("OWNER"))).items, []);
    assert.deepEqual((await service.search({ ...query("OWNER"), q: place.name })).items, []);
    assert.ok((await directory.listApproved("FANHUB")).some((item) => item.place.id === place.id));
    assert.ok(!(await directory.listApproved("OWNER")).some((item) => item.place.id === place.id));

    const ownership = await db.placeOwnership.create({
      data: { placeId: place.id, userId: publisher.id, verifiedByUserId: admin.id },
    });
    const afterApproval = await service.search(query("OWNER"));
    assert.equal(afterApproval.items[0]?.place.directorySource, "OWNER");
    assert.equal(afterApproval.items[0]?.place.hasActiveVerifiedOwnership, true);
    assert.deepEqual((await service.search(query("FANHUB"))).items, []);
    const byFan = await service.search(byOrigin("FANHUB"));
    assert.equal(byFan.items[0]?.place.hasActiveVerifiedOwnership, true);
    assert.equal(byFan.items[0]?.place.submissionOrigin, "FANHUB");
    assert.deepEqual((await service.search(byOrigin("OWNER"))).items, []);
    assert.ok((await directory.listApproved()).some((item) => item.place.id === place.id));
    assert.ok((await directory.listApproved("FANHUB")).some((item) => item.place.id === place.id));
    assert.ok(!(await directory.listApproved("OWNER")).some((item) => item.place.id === place.id));
    assert.equal(
      (
        await db.place.findUniqueOrThrow({
          where: { id: place.id },
          select: { submissionOrigin: true },
        })
      ).submissionOrigin,
      "FANHUB",
    );

    await db.placeOwnership.update({
      where: { id: ownership.id },
      data: { revokedAt: new Date() },
    });
    const afterRevocation = await service.search(query("FANHUB"));
    assert.equal(afterRevocation.items[0]?.place.directorySource, "FANHUB");
    assert.equal(afterRevocation.items[0]?.place.hasActiveVerifiedOwnership, false);
    assert.deepEqual((await service.search(query("OWNER"))).items, []);
  } finally {
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [publisher.id, admin.id] } } });
  }
});

test("Pitch directory filters approved Places by original submission source and keeps unknown in All", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const publisher = await db.user.create({ data: {} });
  const ids: string[] = [];
  try {
    for (const [index, submissionOrigin, status] of [
      [0, "OWNER", "APPROVED"],
      [1, "FANHUB", "APPROVED"],
      [2, null, "APPROVED"],
      [3, "FANHUB", "PENDING"],
    ] as const) {
      const place = await db.place.create({
        data: {
          slug: `pitch-origin-${suffix}-${index}`,
          name: `Pitch origin ${suffix} ${index}`,
          address: `${index} Provenance Road`,
          suggestedByUserId: publisher.id,
          submissionOrigin,
          moderationStatus: status,
          capabilities: { create: { kind: "PITCH", status } },
        },
      });
      ids.push(place.id);
    }
    const directory = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
    const selected = (items: readonly { place: { id: string } }[]) =>
      items
        .map((item) => item.place.id)
        .filter((id) => ids.includes(id))
        .sort();
    assert.deepEqual(selected(await directory.listApproved()), ids.slice(0, 3).sort());
    assert.deepEqual(selected(await directory.listApproved("OWNER")), [ids[0]]);
    assert.deepEqual(selected(await directory.listApproved("FANHUB")), [ids[1]]);
  } finally {
    await db.place.deleteMany({ where: { id: { in: ids } } });
    await db.user.delete({ where: { id: publisher.id } });
  }
});
