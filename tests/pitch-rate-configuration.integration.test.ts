import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pitchAvailabilitySearchQuerySchema } from "@hooma/contracts/pitch";
import { getDatabaseClient, Prisma, PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../apps/api/src/modules/audit/application/audit-writer.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchRateService } from "../apps/api/src/modules/pitch/application/pitch-rate.service.js";
import { PitchRateError } from "../apps/api/src/modules/pitch/application/pitch-rate.error.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaPitchRateRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-rate.repository.js";
import { PrismaPitchSearchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-search.repository.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";

const db = getDatabaseClient();

test("combined rates save is atomic, retry-safe and serialized with bookings, hours and rates", async () => {
  const [owner, other, customer] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const slug = `pitch-rate-configuration-${randomUUID()}`;
  const place = await db.place.create({
    data: {
      slug,
      name: "Combined rates test",
      address: "1 Test Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner!.id,
      ownerships: { create: { userId: owner!.id, verifiedByUserId: other!.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Combined rates test",
          hourlyRateMinor: 40_000,
          currency: "TND",
          reviewedByUserId: other!.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Combined field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 90,
      baseRateMinor: 40_000,
      currency: "TND",
      schedules: { create: { weekday: "MONDAY", startMinute: 600, endMinute: 1200 } },
    },
  });
  const audit = new PrismaAuditWriter(db);
  const access = {
    async isPlatformAdmin(id: string) {
      return id === other!.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return false;
    },
    async requireCapability() {},
  };
  const places = new PlaceService(new PrismaPlaceRepository(db, audit), access, {
    resolve: async (value) => value,
  });
  const rateService = (writer: AuditWriter = audit) =>
    new PitchRateService(new PrismaPitchRateRepository(db, writer), places, access);
  const booking = new PitchBookingService(
    new PrismaPitchBookingRepository(db, audit),
    () => new Date("2030-03-01T00:00:00Z"),
  );
  const rates = rateService();
  const read = () => rates.getPricing(owner!.id, place.id, resource.id);
  const save = (input: Parameters<typeof rates.updatePricing>[3], writer?: AuditWriter) =>
    rateService(writer).updatePricing(owner!.id, place.id, resource.id, input);
  const logs = () => db.auditLog.count({ where: { entityId: resource.id } });
  const scheduleRepo = new PrismaPitchScheduleRepository(db, audit);
  const quoteInput = { startsAt: "2030-03-04T09:00:00.000Z", durationMinutes: 90 };
  // The observer must have its own pool: the writer, snapshot and three contending
  // operations may already occupy all five connections on a two-core runner.
  const observer = new PrismaClient();
  const observedRates = new PrismaPitchRateRepository(observer, new PrismaAuditWriter(observer));
  const release = Promise.withResolvers<void>();
  const readRemaining = Promise.withResolvers<void>();
  const pending: Promise<unknown>[] = [];
  function track<T>(promise: Promise<T>): Promise<T> {
    pending.push(Promise.allSettled([promise]));
    return promise;
  }

  try {
    const historical = await booking.createBooking(customer!.id, place.id, resource.id, {
      ...quoteInput,
      expectedAmountMinor: 60_000,
      expectedCurrency: "TND",
      idempotencyKey: randomUUID(),
      paymentMethod: "PAY_BY_PHONE",
    });
    await db.pitchBooking.update({
      where: { id: historical.booking.id },
      data: { status: "COMPLETED" },
    });

    const before = await read();
    const input = {
      slotDurationMinutes: 120,
      baseRateMinor: 50_000,
      currency: "TND" as const,
      rules: [{ weekday: "MONDAY" as const, startMinute: 720, endMinute: 840, priceMinor: 75_000 }],
      expectedRevision: before.revision,
    };
    const beforeLogs = await logs();
    await assert.rejects(
      save({ ...input, baseRateMinor: -1 }),
      (e) => e instanceof PitchRateError && e.statusCode === 400,
    );
    await assert.rejects(
      save({ ...input, slotDurationMinutes: 75 }),
      (e) => e instanceof PitchRateError && e.statusCode === 400,
    );
    await assert.rejects(
      rates.updatePricing(other!.id, place.id, resource.id, input),
      (e) => e instanceof PitchRateError && e.statusCode === 403,
    );
    await save(input, {
      write: (entry) => audit.write(entry),
      async writeInTransaction(entry, tx) {
        await audit.writeInTransaction(entry, tx);
        if (entry.action === "PITCH_RESOURCE_PRICING_UPDATED") {
          await tx.$queryRaw(Prisma.sql`SELECT 1 / 0`);
        }
      },
    }).then(
      () => assert.fail("audit transaction should fail"),
      () => {},
    );
    assert.deepEqual(await read(), before, "both writes must roll back after a database error");
    assert.equal(await logs(), beforeLogs, "both audit events must roll back");

    const paused = Promise.withResolvers<void>();
    const changing = track(
      save(input, {
        write: (entry) => audit.write(entry),
        async writeInTransaction(entry, tx) {
          await audit.writeInTransaction(entry, tx);
          if (entry.action === "PITCH_RESOURCE_UPDATED") {
            paused.resolve();
            await release.promise;
          }
        },
      }),
    );
    void changing.catch((error) => paused.reject(error));
    await paused.promise;
    const candidatesRead = Promise.withResolvers<void>();
    const search = new PrismaPitchSearchRepository(db);
    const query = pitchAvailabilitySearchQuerySchema.parse({
      placeId: place.id,
      resourceId: resource.id,
      date: "2030-03-04",
    });
    const snapshot = track(
      search.withReadSnapshot(async (readSearch) => {
        const candidates = await readSearch.listCandidates(query);
        candidatesRead.resolve();
        await readRemaining.promise;
        return {
          candidates: candidates.items,
          rules: await readSearch.listRateRules([resource.id]),
        };
      }),
    );
    void snapshot.catch((error) => candidatesRead.reject(error));
    await candidatesRead.promise;
    const queuedBooking = booking.createBooking(customer!.id, place.id, resource.id, {
      ...quoteInput,
      expectedAmountMinor: 60_000,
      expectedCurrency: "TND",
      idempotencyKey: randomUUID(),
      paymentMethod: "CASH",
      expectedSession: { endsAt: "2030-03-04T10:30:00.000Z", timeZone: "Africa/Tunis" },
    });
    const queuedHours = scheduleRepo.replaceResourceSchedule(owner!.id, place.id, resource.id, [
      { weekday: "MONDAY", startMinute: 600, endMinute: 1320 },
    ]);
    const queuedRates = save({ ...input, baseRateMinor: 80_000 });
    const queued = track(Promise.allSettled([queuedBooking, queuedHours, queuedRates]));
    try {
      assert.deepEqual(
        await observedRates.getPricing(place.id, resource.id),
        before,
        "an independent connection sees the original configuration before commit",
      );
    } finally {
      release.resolve();
    }
    const committed = await changing.finally(readRemaining.resolve);
    const oldSnapshot = await snapshot;
    assert.equal(oldSnapshot.candidates[0]?.slotDurationMinutes, 90);
    assert.deepEqual(
      oldSnapshot.rules,
      [],
      "a search that straddles commit cannot mix old duration with new peak rates",
    );
    const newSnapshot = await search.withReadSnapshot(async (readSearch) => ({
      candidates: (await readSearch.listCandidates(query)).items,
      rules: await readSearch.listRateRules([resource.id]),
    }));
    assert.equal(newSnapshot.candidates[0]?.slotDurationMinutes, 120);
    assert.equal(newSnapshot.rules[0]?.priceMinor, 75_000);
    assert.equal(committed.slotDurationMinutes, 120);
    assert.equal(committed.baseRateMinor, 50_000);
    const results = await queued;
    assert.ok(results[0]!.status === "rejected" && results[0]!.reason instanceof PitchBookingError);
    assert.equal(results[0]!.reason.code, "PITCH_SLOT_UNAVAILABLE");
    assert.ok(results[1]!.status === "fulfilled");
    assert.equal(results[1]!.value.kind, "SAVED");
    assert.ok(results[2]!.status === "rejected" && results[2]!.reason instanceof PitchRateError);
    assert.equal(results[2]!.reason.code, "PITCH_CONFIGURATION_CHANGED");
    assert.deepEqual(await read(), committed);
    assert.equal(
      (await booking.getQuote(place.id, resource.id, { ...quoteInput, durationMinutes: 120 }))
        .amountMinor,
      100_000,
    );
    const afterLogs = await logs();
    assert.deepEqual(
      await save(input),
      committed,
      "lost response can be retried with original revision",
    );
    assert.equal(await logs(), afterLogs, "an identical retry must not duplicate audit events");
    const retained = await db.pitchBooking.findUniqueOrThrow({
      where: { id: historical.booking.id },
    });
    assert.equal(retained.durationMinutes, 90);
    assert.equal(retained.quotedPriceMinor, 60_000);

    await booking.createBooking(customer!.id, place.id, resource.id, {
      ...quoteInput,
      durationMinutes: 120,
      expectedAmountMinor: 100_000,
      expectedCurrency: "TND",
      idempotencyKey: randomUUID(),
      paymentMethod: "CASH",
    });
    await assert.rejects(
      save({ ...input, slotDurationMinutes: 180, expectedRevision: committed.revision }),
      (e) => e instanceof PitchRateError && e.code === "PITCH_ACTIVE_BOOKING_CONFLICT",
    );
    assert.deepEqual(await read(), committed);
  } finally {
    // On failure, release paused readers and writers before deleting any fixture rows.
    release.resolve();
    readRemaining.resolve();
    await Promise.all(pending);
    await observer.$disconnect();
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner!.id, other!.id, customer!.id] } } });
  }
});
