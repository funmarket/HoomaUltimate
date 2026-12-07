import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchScheduleError } from "../apps/api/src/modules/pitch/application/pitch-schedule.error.js";
import { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const db = getDatabaseClient();

async function createFixture() {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-schedule-${suffix}`,
      name: `Pitch Schedule ${suffix}`,
      address: "10 Schedule Road",
      countryCode: "US",
      timezone: "America/New_York",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Approved Pitch for schedule tests",
          hourlyRateMinor: 55_000,
          currency: "USD",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Schedule test field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const access: PlatformAdminAccessPort = {
    async isPlatformAdmin(userId) {
      return userId === admin.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const placeService = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db)),
    access,
    { resolve: async (value) => value },
  );
  const repository = new PrismaPitchScheduleRepository(db, new PrismaAuditWriter(db));
  return {
    owner,
    admin,
    outsider,
    place,
    resource,
    repository,
    service: new PitchScheduleService(repository, placeService, access),
    async cleanup() {
      await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, outsider.id] } } });
    },
  };
}

test("Pitch schedule replacement validates overlap atomically and isolates each resource", async () => {
  const fixture = await createFixture();
  try {
    const saved = await fixture.service.replaceSchedule(
      fixture.owner.id,
      fixture.place.id,
      fixture.resource.id,
      [
        { weekday: "MONDAY", startMinute: 540, endMinute: 720 },
        { weekday: "MONDAY", startMinute: 720, endMinute: 900 },
        { weekday: "FRIDAY", startMinute: 1320, endMinute: 1440 },
      ],
    );
    assert.equal(saved.length, 3);
    assert.deepEqual(
      saved.map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute })),
      [
        { weekday: "MONDAY", startMinute: 540, endMinute: 720 },
        { weekday: "MONDAY", startMinute: 720, endMinute: 900 },
        { weekday: "FRIDAY", startMinute: 1320, endMinute: 1440 },
      ],
    );
    await assert.rejects(
      fixture.service.replaceSchedule(fixture.owner.id, fixture.place.id, fixture.resource.id, [
        { weekday: "MONDAY", startMinute: 540, endMinute: 720 },
        { weekday: "MONDAY", startMinute: 719, endMinute: 800 },
      ]),
      (error: unknown) => error instanceof PitchScheduleError && error.statusCode === 400,
    );
    assert.equal(
      (await fixture.service.listSchedule(fixture.owner.id, fixture.place.id, fixture.resource.id))
        .length,
      3,
    );

    const secondResource = await db.pitchResource.create({
      data: {
        pitchCapabilityId: fixture.place.capabilities[0]!.id,
        name: "Separate field",
        format: "SEVEN_V_SEVEN",
        surfaceType: "NATURAL_GRASS",
        environment: "OUTDOOR",
      },
    });
    try {
      assert.deepEqual(
        await fixture.service.listSchedule(fixture.owner.id, fixture.place.id, secondResource.id),
        [],
      );
    } finally {
      await db.pitchResource.delete({ where: { id: secondResource.id } });
    }
  } finally {
    await fixture.cleanup();
  }
});

test("opening-hours editor payloads persist and read back exactly, including overnight splits, the window cap and clearing", async () => {
  const fixture = await createFixture();
  const read = async () =>
    (
      await fixture.service.listSchedule(fixture.owner.id, fixture.place.id, fixture.resource.id)
    ).map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute }));
  const replace = (entries: Parameters<typeof fixture.service.replaceSchedule>[3]) =>
    fixture.service.replaceSchedule(
      fixture.owner.id,
      fixture.place.id,
      fixture.resource.id,
      entries,
    );
  try {
    // An overnight venue is stored as an evening window ending at 24:00 plus a morning window.
    const overnight = [
      { weekday: "SATURDAY", startMinute: 0, endMinute: 120 },
      { weekday: "FRIDAY", startMinute: 1080, endMinute: 1440 },
    ] as const;
    await replace([...overnight]);
    const afterOvernight = await read();
    assert.equal(afterOvernight.length, 2);
    for (const entry of overnight)
      assert.ok(
        afterOvernight.some(
          (row) =>
            row.weekday === entry.weekday &&
            row.startMinute === entry.startMinute &&
            row.endMinute === entry.endMinute,
        ),
      );

    // The canonical cap (28) saves in full and reads back in full.
    const weekdays = [
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
      "SUNDAY",
    ] as const;
    const full = weekdays.flatMap((weekday) =>
      [0, 1, 2, 3].map((index) => ({
        weekday,
        startMinute: index * 360,
        endMinute: index * 360 + 300,
      })),
    );
    assert.equal(full.length, 28);
    await replace(full);
    assert.equal((await read()).length, 28);

    // Replacing with fewer windows deletes the removed ones (no stale rows).
    const reduced = [{ weekday: "MONDAY", startMinute: 480, endMinute: 1320 }] as const;
    await replace([...reduced]);
    assert.deepEqual(await read(), [...reduced]);

    // A rejected replacement leaves the saved hours untouched.
    await assert.rejects(replace([...full, { weekday: "MONDAY", startMinute: 1, endMinute: 2 }]));
    assert.deepEqual(await read(), [...reduced]);

    // Clearing all windows is a valid save and reads back empty.
    await replace([]);
    assert.deepEqual(await read(), []);
  } finally {
    await fixture.cleanup();
  }
});

test("Pitch owner blocks are real instants, auditable, half-open, and create no fake users", async () => {
  const fixture = await createFixture();
  try {
    const userCountBefore = await db.user.count();
    await assert.rejects(
      fixture.service.createBlock(fixture.outsider.id, fixture.place.id, fixture.resource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        endsAt: "2030-03-04T12:00:00.000Z",
        reason: "PHONE_RESERVATION",
      }),
      (error: unknown) => error instanceof PitchScheduleError && error.statusCode === 403,
    );
    const blocks = await fixture.service.createBlock(
      fixture.owner.id,
      fixture.place.id,
      fixture.resource.id,
      {
        startsAt: "2030-03-04T11:00:00.000Z",
        endsAt: "2030-03-04T12:00:00.000Z",
        reason: "PHONE_RESERVATION",
        note: "Confirmed by phone with owner",
      },
    );
    assert.equal(await db.user.count(), userCountBefore);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0]!.reason, "PHONE_RESERVATION");

    assert.equal(
      (
        await fixture.repository.listActiveBlocks(
          fixture.place.id,
          fixture.resource.id,
          new Date("2030-03-04T11:30:00.000Z"),
          new Date("2030-03-04T12:30:00.000Z"),
        )
      ).length,
      1,
    );
    assert.equal(
      (
        await fixture.repository.listActiveBlocks(
          fixture.place.id,
          fixture.resource.id,
          new Date("2030-03-04T12:00:00.000Z"),
          new Date("2030-03-04T13:00:00.000Z"),
        )
      ).length,
      0,
      "an adjacent range starts when the previous half-open block ends",
    );

    const cancelled = await fixture.service.cancelBlock(
      fixture.owner.id,
      fixture.place.id,
      fixture.resource.id,
      blocks[0]!.id,
    );
    assert.ok(cancelled[0]!.cancelledAt);
    assert.equal(
      (
        await fixture.repository.listActiveBlocks(
          fixture.place.id,
          fixture.resource.id,
          new Date("2030-03-04T11:30:00.000Z"),
          new Date("2030-03-04T11:45:00.000Z"),
        )
      ).length,
      0,
    );
    assert.equal(
      await db.auditLog.count({
        where: {
          entityType: "PitchScheduleBlock",
          entityId: { in: blocks.map(({ id }) => id) },
          action: { in: ["PITCH_SCHEDULE_BLOCK_CREATED", "PITCH_SCHEDULE_BLOCK_CANCELLED"] },
        },
      }),
      2,
    );
  } finally {
    await fixture.cleanup();
  }
});
