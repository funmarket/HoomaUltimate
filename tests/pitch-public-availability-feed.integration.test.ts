import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { PrismaPitchCalendarRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-calendar.repository.js";
import { createPitchPublicRouter } from "../apps/api/src/modules/pitch/http/pitch-public.routes.js";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import { pitchPublicAvailabilitySchema } from "@hooma/contracts/pitch";

const db = getDatabaseClient();
test("public HTTP feed enforces venue/resource isolation, approval and archival with a strict privacy response", async (t) => {
  const [owner, verifier, booker] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const auditWriter = new PrismaAuditWriter(db);
  const place = await db.place.create({
    data: {
      slug: `feed-${crypto.randomUUID()}`,
      name: "Feed venue",
      address: "Test address",
      moderationStatus: "APPROVED",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: verifier.id } },
      capabilities: {
        create: { kind: "PITCH", status: "APPROVED", hourlyRateMinor: 80000, currency: "TND" },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Feed field",
      format: "FIVE_V_FIVE",
      environment: "OUTDOOR",
      surfaceType: "ARTIFICIAL_TURF",
      slotDurationMinutes: 60,
      baseRateMinor: 80000,
      currency: "TND",
      schedules: { create: { weekday: "TUESDAY", startMinute: 600, endMinute: 780 } },
    },
  });
  await db.pitchScheduleBlock.create({
    data: {
      resourceId: resource.id,
      startsAt: new Date("2030-06-11T09:00Z"),
      endsAt: new Date("2030-06-11T10:00Z"),
      reason: "MAINTENANCE",
    },
  });
  // Interpose a second PostgreSQL transaction after the reader has already captured
  // the resource row. Production code uses the unextended Prisma client.
  let afterSourceRead: (() => Promise<void>) | undefined;
  const readDb = db.$extends({
    query: {
      pitchResource: {
        async findFirst({ args, query }) {
          const source = await query(args);
          const commit = afterSourceRead;
          afterSourceRead = undefined;
          await commit?.();
          return source;
        },
      },
    },
  }) as unknown as typeof db;
  const now = () => new Date("2030-06-01T00:00Z");
  const app = express();
  app.use(
    "/api/public/v1/pitch",
    createPitchPublicRouter(
      null as never,
      null as never,
      null as never,
      new PitchCalendarService(new PrismaPitchCalendarRepository(readDb), now),
    ),
  );
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/public/v1/pitch`;
  try {
    const path = `/${place.id}/resources/${resource.id}/availability?from=2030-06-11`;
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(pitchPublicAvailabilitySchema.safeParse(body).success, true);
    assert.equal(body.days.length, 7);
    assert.equal(body.days[0].slots.length, 2);
    assert.deepEqual(Object.keys(body).sort(), [
      "bookable",
      "days",
      "resourceId",
      "resourceName",
      "slotDurationMinutes",
      "timeZone",
      "unavailableReason",
    ]);
    assert.deepEqual(Object.keys(body.days[0].slots[0]).sort(), [
      "currency",
      "durationMinutes",
      "endsAt",
      "hourlyRateMinor",
      "localEnd",
      "localStart",
      "slotPriceMinor",
      "startsAt",
    ]);
    assert.ok(!JSON.stringify(body).includes("PRIVATE_REASON"));
    assert.equal(
      (await fetch(`${base}/wrong/resources/${resource.id}/availability?from=2030-06-11`)).status,
      404,
    );
    assert.equal((await fetch(base + path + "&days=15")).status, 400);
    assert.equal((await fetch(base + path.replace("2030-06-11", "2030-02-31"))).status, 400);
    await t.test("rejects a range extending past a four-digit calendar year", async () => {
      const invalidRange = await fetch(base + path.replace("2030-06-11", "9999-12-29"));
      assert.equal(invalidRange.status, 400);
      assert.equal((await invalidRange.json()).error.code, "INVALID_PITCH_CALENDAR_DATE");

      const lateWindow = await db.pitchResourceSchedule.create({
        data: { resourceId: resource.id, weekday: "FRIDAY", startMinute: 1080, endMinute: 1380 },
      });
      const lastDay = base + path.replace("2030-06-11", "9999-12-31") + "&days=1";
      try {
        // The final four-digit local date is fine when its published instants fit the contract.
        const east = await fetch(lastDay);
        assert.equal(east.status, 200);
        const eastFeed = pitchPublicAvailabilitySchema.parse(await east.json());
        assert.equal(eastFeed.days[0]!.slots.length, 5);

        await db.place.update({ where: { id: place.id }, data: { timezone: "America/Toronto" } });
        const west = await fetch(lastDay);
        assert.equal(west.status, 400);
        assert.equal((await west.json()).error.code, "INVALID_PITCH_CALENDAR_DATE");
      } finally {
        await db.place.update({ where: { id: place.id }, data: { timezone: "Africa/Tunis" } });
        await db.pitchResourceSchedule.delete({ where: { id: lateWindow.id } });
      }
    });

    const writeNewSnapshot = (minutes: number, baseRateMinor: number) => async () => {
      await db.$transaction([
        db.pitchResource.update({
          where: { id: resource.id },
          data: { slotDurationMinutes: minutes, baseRateMinor },
        }),
        db.pitchScheduleBlock.create({
          data: {
            resourceId: resource.id,
            startsAt: new Date("2030-06-11T10:00Z"),
            endsAt: new Date("2030-06-11T12:00Z"),
            reason: "MAINTENANCE",
          },
        }),
      ]);
    };
    const reset = async () => {
      await db.pitchScheduleBlock.deleteMany({
        where: { resourceId: resource.id, startsAt: new Date("2030-06-11T10:00Z") },
      });
      await db.pitchResource.update({
        where: { id: resource.id },
        data: { slotDurationMinutes: 60, baseRateMinor: 80000 },
      });
    };

    await t.test(
      "availability uses one PostgreSQL snapshot across config and conflict reads",
      async () => {
        try {
          // The in-flight feed must see both the previous configuration and previous conflicts.
          afterSourceRead = writeNewSnapshot(90, 95000);
          const before = pitchPublicAvailabilitySchema.parse(
            await (await fetch(base + path)).json(),
          );
          assert.equal(
            afterSourceRead,
            undefined,
            "the concurrent write must occur in the tested request",
          );
          assert.equal(before.slotDurationMinutes, 60);
          assert.deepEqual(
            before.days[0]!.slots.map(({ localStart, slotPriceMinor }) => [
              localStart,
              slotPriceMinor,
            ]),
            [
              ["11:00", 80000],
              ["12:00", 80000],
            ],
          );
          const after = pitchPublicAvailabilitySchema.parse(
            await (await fetch(base + path)).json(),
          );
          assert.equal(after.slotDurationMinutes, 90);
          assert.deepEqual(after.days[0]!.slots, []);
        } finally {
          afterSourceRead = undefined;
          await reset();
        }
      },
    );

    await t.test(
      "quote uses one PostgreSQL snapshot across config and conflict reads",
      async () => {
        try {
          // The quote's exact overlap window is evaluated against that same read snapshot.
          const quote = new PitchBookingService(
            new PrismaPitchBookingRepository(readDb, new PrismaAuditWriter(db)),
            now,
          );
          const request = { startsAt: "2030-06-11T10:00:00.000Z", durationMinutes: 60 };
          afterSourceRead = writeNewSnapshot(60, 95000);
          assert.equal((await quote.getQuote(place.id, resource.id, request)).amountMinor, 80000);
          assert.equal(afterSourceRead, undefined);
          await assert.rejects(quote.getQuote(place.id, resource.id, request), {
            code: "PITCH_SLOT_UNAVAILABLE",
          });
        } finally {
          afterSourceRead = undefined;
          await reset();
        }
      },
    );

    await t.test(
      "a booking committing mid-read only changes the next availability response",
      async () => {
        const bookings = new PitchBookingService(
          new PrismaPitchBookingRepository(db, auditWriter),
          now,
        );
        const startsAt = "2030-06-11T10:00:00.000Z";
        const idempotencyKey = crypto.randomUUID();
        let bookingId: string | undefined;
        try {
          afterSourceRead = async () => {
            const created = await bookings.createBooking(booker.id, place.id, resource.id, {
              startsAt,
              durationMinutes: 60,
              idempotencyKey,
              paymentMethod: "PAY_BY_PHONE",
              expectedAmountMinor: 80000,
              expectedCurrency: "TND",
            });
            assert.equal(created.kind, "CREATED");
            bookingId = created.booking.id;
          };
          const before = await fetch(base + path);
          assert.equal(before.status, 200);
          const inFlight = pitchPublicAvailabilitySchema.parse(await before.json());
          assert.ok(bookingId, "the application booking writer committed during this read");
          const committed = await db.pitchBooking.findUniqueOrThrow({ where: { id: bookingId } });
          assert.equal(committed.status, "ACTIVE");
          assert.equal(committed.startsAt.toISOString(), startsAt);
          assert.deepEqual(
            inFlight.days[0]!.slots.map((slot) => slot.localStart),
            ["11:00", "12:00"],
          );

          const after = await fetch(base + path);
          assert.equal(after.status, 200);
          const fresh = pitchPublicAvailabilitySchema.parse(await after.json());
          assert.deepEqual(
            fresh.days[0]!.slots.map((slot) => slot.localStart),
            ["12:00"],
          );
        } finally {
          afterSourceRead = undefined;
          await db.auditLog.deleteMany({
            where: { actorUserId: booker.id, action: "PITCH_BOOKING_CREATED" },
          });
          await db.pitchBooking.deleteMany({
            where: { bookedByUserId: booker.id, resourceId: resource.id, idempotencyKey },
          });
        }
      },
    );

    await t.test("opening hours committed mid-quote only affect the next quote", async () => {
      const schedules = new PrismaPitchScheduleRepository(db, auditWriter);
      const quote = new PitchBookingService(
        new PrismaPitchBookingRepository(readDb, auditWriter),
        now,
      );
      const request = { startsAt: "2030-06-11T10:00:00.000Z", durationMinutes: 60 };
      const shifted = [{ weekday: "TUESDAY" as const, startMinute: 720, endMinute: 900 }];
      const original = [{ weekday: "TUESDAY" as const, startMinute: 600, endMinute: 780 }];
      try {
        afterSourceRead = async () => {
          const saved = await schedules.replaceResourceSchedule(
            owner.id,
            place.id,
            resource.id,
            shifted,
          );
          assert.equal(saved.kind, "SAVED");
        };
        const inFlight = await quote.getQuote(place.id, resource.id, request);
        assert.equal(afterSourceRead, undefined);
        assert.equal(inFlight.startsAt, request.startsAt);
        assert.equal(inFlight.endsAt, "2030-06-11T11:00:00.000Z");
        assert.equal(inFlight.amountMinor, 80000);
        const committed = await schedules.listResourceSchedule(place.id, resource.id);
        assert.deepEqual(
          committed.map(({ weekday, startMinute, endMinute }) => ({
            weekday,
            startMinute,
            endMinute,
          })),
          shifted,
        );
        await assert.rejects(quote.getQuote(place.id, resource.id, request), {
          code: "PITCH_SLOT_OUTSIDE_SCHEDULE",
        });
      } finally {
        afterSourceRead = undefined;
        const restored = await schedules.replaceResourceSchedule(
          owner.id,
          place.id,
          resource.id,
          original,
        );
        assert.equal(restored.kind, "SAVED");
        await db.auditLog.deleteMany({ where: { actorUserId: owner.id, entityId: resource.id } });
      }
    });

    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.createMany({
      data: (
        ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const
      ).map((weekday) => ({ resourceId: resource.id, weekday, startMinute: 600, endMinute: 960 })),
    });
    for (const minutes of [60, 90]) {
      await db.pitchResource.update({
        where: { id: resource.id },
        data: { slotDurationMinutes: minutes },
      });
      const elapsed: number[] = [];
      let bytes = 0;
      for (let i = 0; i < 6; i++) {
        const start = performance.now();
        const typical = await fetch(base + path);
        assert.equal(typical.status, 200);
        const json = await typical.text();
        if (i > 0) elapsed.push(performance.now() - start);
        bytes = Buffer.byteLength(json);
        const feed = pitchPublicAvailabilitySchema.parse(JSON.parse(json));
        assert.equal(feed.days.length, 7);
        assert.ok(feed.days.every((day) => day.slots.length === 360 / minutes));
      }
      elapsed.sort((a, b) => a - b);
      t.diagnostic(
        `7-day HTTP/PostgreSQL · ${minutes} min slots · ${bytes} bytes · warm median ${elapsed[2]!.toFixed(1)} ms (5 requests)`,
      );
    }
    await db.pitchResource.update({ where: { id: resource.id }, data: { archivedAt: new Date() } });
    assert.equal((await fetch(base + path)).status, 404);
    await db.pitchResource.update({ where: { id: resource.id }, data: { archivedAt: null } });
    await db.placeCapability.update({
      where: { id: place.capabilities[0]!.id },
      data: { status: "PENDING" },
    });
    assert.equal((await fetch(base + path)).status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.placeCapability.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, verifier.id, booker.id] } } });
  }
});
