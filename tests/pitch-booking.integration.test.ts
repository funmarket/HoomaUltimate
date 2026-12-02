import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, Prisma } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";
import { PrismaPitchSearchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-search.repository.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import {
  lockApprovedPitchForVerifiedOwner,
  lockPitchResourceForMutation,
} from "../apps/api/src/modules/pitch/infrastructure/pitch-resource-lock.persistence.js";
import { pitchAvailabilitySearchQuerySchema } from "@hooma/contracts/pitch";
import { createPitchBookingPaymentNotificationHandler } from "../apps/worker/src/notifications/pitch-booking-payment-notification.js";
import { PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC } from "@hooma/contracts/pitch";
import { PITCH_BOOKING_CASH_EXPIRED_TOPIC } from "@hooma/contracts/pitch";
import { expireDuePitchCashBookings } from "../apps/worker/src/pitch/pitch-booking-expiry.js";
import { createPitchBookingCashExpiryNotificationHandler } from "../apps/worker/src/notifications/pitch-booking-cash-expiry-notification.js";

const db = getDatabaseClient();
const acceptedQuote = (expectedAmountMinor: number, expectedCurrency = "TND") => ({
  expectedAmountMinor,
  expectedCurrency,
});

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
  const concurrencyResource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: capabilityId,
      name: "Concurrent free field",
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
      [freeResource, paidResource, independentResource, concurrencyResource].map((resource) =>
        db.pitchResourceSchedule.create({
          data: {
            resourceId: resource.id,
            weekday: "MONDAY",
            startMinute: resource.id === paidResource.id ? 480 : 600,
            endMinute: 780,
          },
        }),
      ),
    );
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, independentResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: "e480c5c2-f5b4-4f06-bd6c-4e88b55b1eb2",
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_QUOTE_REQUIRED",
    );
    assert.equal(await db.pitchBooking.count({ where: { resourceId: independentResource.id } }), 0);
    const races = await Promise.allSettled([
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: firstKey,
        ...acceptedQuote(0),
      }),
      service.createBooking(secondBooker.id, place.id, freeResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: secondKey,
        ...acceptedQuote(0),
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

    let releaseOwnerMutation!: () => void;
    let reportOwnerMutationLocked!: () => void;
    const ownerMutationLocked = new Promise<void>(
      (resolve) => (reportOwnerMutationLocked = resolve),
    );
    let ownerMutationPid = 0;
    const ownerMutation = db.$transaction(async (tx) => {
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
        SELECT pg_backend_pid() AS pid
      `);
      ownerMutationPid = backend!.pid;
      const ownership = await lockApprovedPitchForVerifiedOwner(tx, place.id, owner.id);
      assert.equal(ownership.kind, "LOCKED");
      if (ownership.kind !== "LOCKED") return;
      assert.deepEqual(
        await lockPitchResourceForMutation(tx, ownership.pitchCapabilityId, independentResource.id),
        { kind: "LOCKED" },
      );
      reportOwnerMutationLocked();
      await new Promise<void>((resolve) => (releaseOwnerMutation = resolve));
    });
    await Promise.race([
      ownerMutationLocked,
      ownerMutation.then(() => {
        throw new Error("Owner mutation transaction completed before acquiring its locks");
      }),
    ]);
    let bookingSettled = false;
    const bookingOnIndependentResource = service
      .createBooking(secondBooker.id, place.id, concurrencyResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "f7254b9a-2b1e-4dad-82bf-d339c7a2bb70",
        ...acceptedQuote(0),
      })
      .then(
        (result) => {
          bookingSettled = true;
          return { ok: true as const, result };
        },
        (error: unknown) => {
          bookingSettled = true;
          return { ok: false as const, error };
        },
      );
    let blockedByOwnerMutation = false;
    let completedBeforeOwnerMutation = false;
    try {
      const waitUntil = Date.now() + 5_000;
      while (!bookingSettled && Date.now() < waitUntil) {
        const [activity] = await db.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
          SELECT COUNT(*) AS count
          FROM pg_stat_activity
          WHERE pid <> ${ownerMutationPid}
            AND wait_event_type = 'Lock'
            AND ${ownerMutationPid} = ANY(pg_blocking_pids(pid))
        `);
        if (Number(activity?.count ?? 0) > 0) {
          blockedByOwnerMutation = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      completedBeforeOwnerMutation = bookingSettled;
      releaseOwnerMutation();
      await ownerMutation;
    }
    const independentBooking = await bookingOnIndependentResource;
    if (!independentBooking.ok) throw independentBooking.error;
    assert.equal(
      blockedByOwnerMutation,
      false,
      "booking another field must not be blocked by an owner mutation locking the first field",
    );
    assert.equal(
      completedBeforeOwnerMutation,
      true,
      "booking another field must not wait on an owner mutation locking the first field",
    );
    assert.equal(independentBooking.result.kind, "CREATED");

    const scheduleRepository = new PrismaPitchScheduleRepository(db, new PrismaAuditWriter(db));
    const bookingBlockRace = await Promise.allSettled([
      service.createBooking(firstBooker.id, place.id, independentResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "2252e8b6-6f71-4eef-8f84-1655119b3381",
        ...acceptedQuote(0),
      }),
      scheduleRepository.createScheduleBlock(owner.id, place.id, independentResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        endsAt: "2030-03-04T12:00:00.000Z",
        reason: "OWNER_BLOCK",
      }),
    ]);
    const [bookingAttempt, blockAttempt] = bookingBlockRace;
    const bookingWon =
      bookingAttempt.status === "fulfilled" && bookingAttempt.value.kind === "CREATED";
    const blockWon = blockAttempt.status === "fulfilled" && blockAttempt.value.kind === "SAVED";
    assert.notEqual(bookingWon, blockWon, "exactly one transaction must reserve the interval");
    if (bookingWon) {
      assert.equal(blockAttempt.status, "fulfilled");
      if (blockAttempt.status === "fulfilled")
        assert.equal(blockAttempt.value.kind, "ACTIVE_BOOKING_CONFLICT");
    } else {
      assert.equal(bookingAttempt.status, "rejected");
      if (bookingAttempt.status === "rejected") {
        assert.ok(bookingAttempt.reason instanceof PitchBookingError);
        assert.equal(bookingAttempt.reason.code, "PITCH_SLOT_UNAVAILABLE");
      }
      assert.equal(blockAttempt.status, "fulfilled");
      if (blockAttempt.status === "fulfilled") assert.equal(blockAttempt.value.kind, "SAVED");
    }
    {
      const active = await db.pitchBooking.count({
        where: {
          resourceId: independentResource.id,
          startsAt: new Date("2030-03-04T11:00:00.000Z"),
          status: "ACTIVE",
        },
      });
      const blocks = await db.pitchScheduleBlock.count({
        where: {
          resourceId: independentResource.id,
          startsAt: new Date("2030-03-04T11:00:00.000Z"),
          cancelledAt: null,
        },
      });
      assert.equal(active + blocks, 1);
    }
    const raceBooking = await db.pitchBooking.findUnique({
      where: {
        bookedByUserId_idempotencyKey: {
          bookedByUserId: firstBooker.id,
          idempotencyKey: "2252e8b6-6f71-4eef-8f84-1655119b3381",
        },
      },
      select: { id: true },
    });
    if (raceBooking) {
      await db.auditLog.deleteMany({
        where: { entityType: "PitchBooking", entityId: raceBooking.id },
      });
      await db.pitchBooking.delete({ where: { id: raceBooking.id } });
    }
    await db.pitchScheduleBlock.deleteMany({
      where: {
        resourceId: independentResource.id,
        startsAt: new Date("2030-03-04T11:00:00.000Z"),
      },
    });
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
      ...acceptedQuote(0),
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
        ...acceptedQuote(0),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_IDEMPOTENCY_KEY_REUSED",
    );
    const adjacent = await service.createBooking(firstBooker.id, place.id, freeResource.id, {
      startsAt: "2030-03-04T10:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "25c1b1a3-d188-45f0-aabc-84e52d2a1191",
      ...acceptedQuote(0),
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
        ...acceptedQuote(0),
      },
    );
    assert.equal(independent.kind, "CREATED");
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "fb53dc12-0a24-41cd-b409-6f8155d9aedc",
        ...acceptedQuote(0),
        paymentMethod: "CASH",
        ...acceptedQuote(0),
      }),
      (error: unknown) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PITCH_PAYMENT_METHOD_NOT_APPLICABLE",
    );

    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, paidResource.id, {
        startsAt: "2030-03-04T07:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "44fc8c00-b664-4e59-a565-2dc005104a81",
        ...acceptedQuote(1000),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_PAYMENT_METHOD_REQUIRED",
    );
    assert.equal(await db.pitchBooking.count({ where: { resourceId: paidResource.id } }), 0);

    const paid = await service.createBooking(firstBooker.id, place.id, paidResource.id, {
      startsAt: "2030-03-04T07:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "44fc8c00-b664-4e59-a565-2dc005104a81",
      ...acceptedQuote(1000),
      paymentMethod: "CASH",
      ...acceptedQuote(1000),
    });
    assert.equal(paid.kind, "CREATED");
    if (paid.kind === "CREATED") {
      assert.equal(paid.booking.paymentMethod, "CASH");
      assert.equal(paid.booking.paymentStatus, "UNPAID");
    }
    assert.equal(await db.pitchBooking.count({ where: { resourceId: paidResource.id } }), 1);

    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, paidResource.id, {
        startsAt: "2030-03-04T07:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "44fc8c00-b664-4e59-a565-2dc005104a81",
        ...acceptedQuote(1000),
        paymentMethod: "PAY_BY_PHONE",
        ...acceptedQuote(1000),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_IDEMPOTENCY_KEY_REUSED",
    );
    const byPhone = await service.createBooking(secondBooker.id, place.id, paidResource.id, {
      startsAt: "2030-03-04T08:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "9493333a-c3fd-4655-9f92-0e8dabc8755d",
      ...acceptedQuote(1000),
      paymentMethod: "PAY_BY_PHONE",
      ...acceptedQuote(1000),
    });
    assert.equal(byPhone.kind, "CREATED");
    if (byPhone.kind === "CREATED") {
      assert.equal(byPhone.booking.paymentMethod, "PAY_BY_PHONE");
      assert.equal(byPhone.booking.paymentStatus, "UNPAID");
      const audit = await db.auditLog.findFirstOrThrow({
        where: { entityType: "PitchBooking", entityId: byPhone.booking.id },
      });
      assert.equal((audit.metadata as Record<string, unknown>).paymentMethod, "PAY_BY_PHONE");
      assert.equal((audit.metadata as Record<string, unknown>).paymentStatus, "UNPAID");
      assert.equal(
        await db.auditLog.count({
          where: {
            entityType: "PitchBooking",
            entityId: byPhone.booking.id,
            action: "PITCH_BOOKING_CREATED",
          },
        }),
        1,
      );
      await assert.rejects(
        service.confirmPaymentReceipt(secondBooker.id, byPhone.booking.id),
        (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_NOT_FOUND",
        "the customer cannot confirm their own payment",
      );
      await assert.rejects(
        service.confirmPaymentReceipt(admin.id, byPhone.booking.id),
        (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_NOT_FOUND",
        "an unverified user cannot confirm payment",
      );
      const confirmed = await service.confirmPaymentReceipt(owner.id, byPhone.booking.id);
      assert.equal(confirmed.kind, "CONFIRMED");
      assert.equal(
        (await db.pitchBooking.findUniqueOrThrow({ where: { id: byPhone.booking.id } }))
          .paymentStatus,
        "PAID",
      );
      assert.equal(
        await db.auditLog.count({
          where: {
            entityType: "PitchBooking",
            entityId: byPhone.booking.id,
            actorUserId: owner.id,
            action: "PITCH_BOOKING_PAYMENT_CONFIRMED",
          },
        }),
        1,
      );
      const paymentEvent = await db.outboxEvent.findFirstOrThrow({
        where: { topic: PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC, aggregateId: byPhone.booking.id },
      });
      const notify = createPitchBookingPaymentNotificationHandler(db);
      const workerEvent = {
        id: paymentEvent.id,
        topic: paymentEvent.topic,
        payload: paymentEvent.payload,
      };
      await notify(workerEvent);
      await notify(workerEvent);
      assert.equal(
        await db.userNotification.count({
          where: { type: "PITCH_BOOKING_PAYMENT_CONFIRMED", contextId: byPhone.booking.id },
        }),
        1,
        "outbox retries create one customer notification",
      );
      assert.equal(
        (await service.confirmPaymentReceipt(owner.id, byPhone.booking.id)).kind,
        "ALREADY_PAID",
      );
    }

    const deadlineService = new PitchBookingService(
      new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
      () => new Date("2030-03-03T10:00:00.000Z"),
    );
    const deadlineQuote = await deadlineService.getQuote(place.id, paidResource.id, {
      startsAt: "2030-03-04T10:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(deadlineQuote.amountMinor, 1000);
    const deadlineCashBooking = await deadlineService.createBooking(
      firstBooker.id,
      place.id,
      paidResource.id,
      {
        startsAt: "2030-03-04T10:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "259d768b-877e-426a-b3ef-57f18bf6cf3d",
        expectedAmountMinor: deadlineQuote.amountMinor,
        expectedCurrency: deadlineQuote.currency,
        paymentMethod: "CASH",
        ...acceptedQuote(1000),
      },
    );
    assert.equal(deadlineCashBooking.kind, "CREATED");
    if (deadlineCashBooking.kind === "CREATED") {
      await assert.rejects(
        deadlineService.confirmPaymentReceipt(owner.id, deadlineCashBooking.booking.id),
        (error: unknown) =>
          error instanceof Error &&
          "code" in error &&
          error.code === "PITCH_CASH_CONFIRMATION_DEADLINE_PASSED",
        "Cash confirmation is closed exactly at startsAt minus 24 elapsed hours",
      );
      assert.equal(
        (await db.pitchBooking.findUniqueOrThrow({ where: { id: deadlineCashBooking.booking.id } }))
          .paymentStatus,
        "UNPAID",
      );
      if (paid.kind === "CREATED") {
        const beforeEarlierCashDeadline = new PitchBookingService(
          new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
          () => new Date("2030-03-03T06:59:59.999Z"),
        );
        assert.equal(
          (await beforeEarlierCashDeadline.confirmPaymentReceipt(owner.id, paid.booking.id)).kind,
          "CONFIRMED",
        );
      }
      const expiry = await expireDuePitchCashBookings(db, new Date("2030-03-03T10:00:00.000Z"));
      assert.equal(expiry.expiredBookings, 1, "the exact Cash deadline cancels the reservation");
      const expiredBooking = await db.pitchBooking.findUniqueOrThrow({
        where: { id: deadlineCashBooking.booking.id },
      });
      assert.equal(expiredBooking.status, "CANCELLED");
      assert.equal(expiredBooking.cancelReason, "CASH_PAYMENT_DEADLINE");
      assert.equal(expiredBooking.paymentStatus, "UNPAID");
      if (paid.kind === "CREATED") {
        const confirmedPaidBooking = await db.pitchBooking.findUniqueOrThrow({
          where: { id: paid.booking.id },
        });
        assert.equal(confirmedPaidBooking.status, "ACTIVE");
        assert.equal(confirmedPaidBooking.paymentStatus, "PAID");
      }
      assert.deepEqual(
        await expireDuePitchCashBookings(db, new Date("2030-03-03T10:00:00.000Z")),
        { expiredBookings: 0 },
        "repeated worker sweeps do not repeat a terminal transition",
      );
      assert.equal(
        await db.auditLog.count({
          where: {
            entityType: "PitchBooking",
            entityId: expiredBooking.id,
            actorUserId: null,
            action: "PITCH_BOOKING_CASH_EXPIRED",
          },
        }),
        1,
        "the system expiry is auditable",
      );
      const expiryEvent = await db.outboxEvent.findFirstOrThrow({
        where: { topic: PITCH_BOOKING_CASH_EXPIRED_TOPIC, aggregateId: expiredBooking.id },
      });
      const notifyExpiry = createPitchBookingCashExpiryNotificationHandler(db);
      const expiryWorkerEvent = {
        id: expiryEvent.id,
        topic: expiryEvent.topic,
        payload: expiryEvent.payload,
      };
      await notifyExpiry(expiryWorkerEvent);
      await notifyExpiry(expiryWorkerEvent);
      assert.equal(
        await db.userNotification.count({
          where: { type: "PITCH_BOOKING_CANCELLED", contextId: expiredBooking.id },
        }),
        1,
        "outbox retries create one customer cancellation notification",
      );

      await db.pitchResource.update({
        where: { id: independentResource.id },
        data: { baseRateMinor: 1000 },
      });
      const phoneReservation = await deadlineService.createBooking(
        firstBooker.id,
        place.id,
        independentResource.id,
        {
          startsAt: "2030-03-04T10:00:00.000Z",
          durationMinutes: 60,
          idempotencyKey: "f3b5f577-f90a-4e74-9c79-c4f9a6e72a65",
          ...acceptedQuote(1000),
          paymentMethod: "PAY_BY_PHONE",
          ...acceptedQuote(1000),
        },
      );
      assert.equal(phoneReservation.kind, "CREATED");
      await db.pitchResource.update({
        where: { id: independentResource.id },
        data: { baseRateMinor: 0 },
      });

      const racingCashReservation = await deadlineService.createBooking(
        secondBooker.id,
        place.id,
        paidResource.id,
        {
          startsAt: "2030-03-04T11:00:00.000Z",
          durationMinutes: 60,
          idempotencyKey: "178fe748-4203-42ca-81f7-9d9407ae1bf5",
          ...acceptedQuote(1000),
          paymentMethod: "CASH",
          ...acceptedQuote(1000),
        },
      );
      assert.equal(racingCashReservation.kind, "CREATED");
      if (racingCashReservation.kind === "CREATED") {
        const justBeforeDeadline = new PitchBookingService(
          new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
          () => new Date("2030-03-03T10:59:59.999Z"),
        );
        const race = await Promise.allSettled([
          justBeforeDeadline.confirmPaymentReceipt(owner.id, racingCashReservation.booking.id),
          expireDuePitchCashBookings(db, new Date("2030-03-03T11:00:00.000Z")),
        ]);
        const confirmation = race[0];
        const expiry = race[1];
        assert.equal(
          expiry.status,
          "fulfilled",
          "expiry must complete without a transaction error",
        );
        if (confirmation.status === "rejected") {
          assert.ok(confirmation.reason instanceof PitchBookingError);
          assert.equal(
            confirmation.reason.code,
            "PITCH_BOOKING_NOT_CONFIRMABLE",
            `confirmation failed for an unexpected reason: ${String(confirmation.reason)}`,
          );
          assert.equal(expiry.value.expiredBookings, 1);
        } else {
          assert.equal(confirmation.value.kind, "CONFIRMED");
          assert.equal(expiry.value.expiredBookings, 0);
        }
        const finalCash = await db.pitchBooking.findUniqueOrThrow({
          where: { id: racingCashReservation.booking.id },
        });
        assert.deepEqual(
          { status: finalCash.status, paymentStatus: finalCash.paymentStatus },
          confirmation.status === "fulfilled"
            ? { status: "ACTIVE", paymentStatus: "PAID" }
            : { status: "CANCELLED", paymentStatus: "UNPAID" },
          "confirmation and expiry must commit only their corresponding serialized outcome",
        );
      }
      if (phoneReservation.kind === "CREATED") {
        const stillPendingPhone = await db.pitchBooking.findUniqueOrThrow({
          where: { id: phoneReservation.booking.id },
        });
        assert.equal(stillPendingPhone.status, "ACTIVE");
        assert.equal(stillPendingPhone.paymentStatus, "UNPAID");
      }
    }

    await db.pitchResource.update({ where: { id: paidResource.id }, data: { baseRateMinor: 0 } });
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, paidResource.id, {
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "c6d3a628-687b-4530-9c51-d1be311064f5",
        ...acceptedQuote(1000),
        paymentMethod: "CASH",
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_PRICE_CHANGED",
    );
    assert.equal(
      await db.pitchBooking.count({
        where: { resourceId: paidResource.id, startsAt: new Date("2030-03-04T09:00:00.000Z") },
      }),
      0,
      "a rejected paid-to-free quote creates no booking",
    );
    const acceptedRefreshedFreeQuote = await service.createBooking(
      firstBooker.id,
      place.id,
      paidResource.id,
      {
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "41c4fb44-d31f-4373-9b1e-724c42d1c5c7",
        ...acceptedQuote(0),
      },
    );
    assert.equal(acceptedRefreshedFreeQuote.kind, "CREATED");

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
    const auditCountBeforeStaleSubmissions = await db.auditLog.count({
      where: { actorUserId: firstBooker.id, action: "PITCH_BOOKING_CREATED" },
    });
    const staleQuoteInput = Object.assign(
      {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "ea7a98cb-677d-4f0d-8a53-6dd7712c810d",
        paymentMethod: "CASH",
        ...acceptedQuote(currentQuote.amountMinor, currentQuote.currency),
      },
      {
        expectedAmountMinor: unchangedQuote.amountMinor,
        expectedCurrency: unchangedQuote.currency,
      },
    );
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, independentResource.id, staleQuoteInput),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_PRICE_CHANGED",
    );
    assert.equal(await db.pitchBooking.count({ where: { resourceId: independentResource.id } }), 2);
    await db.pitchResource.update({
      where: { id: independentResource.id },
      data: { baseRateMinor: 2000 },
    });
    const decreasedQuote = await service.getQuote(place.id, independentResource.id, {
      startsAt: "2030-03-04T11:00:00.000Z",
      durationMinutes: 60,
    });
    assert.equal(decreasedQuote.amountMinor, 2000);
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, independentResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "c2d7bd71-e55c-4eca-8e2d-476a156d0ccb",
        ...acceptedQuote(currentQuote.amountMinor),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_PRICE_CHANGED",
    );
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, independentResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "768b3a70-2682-48c5-a73e-5c1ff32f6945",
        ...acceptedQuote(decreasedQuote.amountMinor, "EUR"),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_PRICE_CHANGED",
    );
    assert.equal(
      await db.pitchBooking.count({
        where: {
          resourceId: independentResource.id,
          startsAt: new Date("2030-03-04T11:00:00.000Z"),
        },
      }),
      0,
    );
    assert.equal(
      await db.auditLog.count({
        where: { actorUserId: firstBooker.id, action: "PITCH_BOOKING_CREATED" },
      }),
      auditCountBeforeStaleSubmissions,
      "stale amount and currency rejections do not write successful booking audit rows",
    );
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

    await db.pitchResource.update({
      where: { id: freeResource.id },
      data: { baseRateMinor: 5000 },
    });
    const replayAfterRateChange = await service.createBooking(
      winnerUserId,
      place.id,
      freeResource.id,
      {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: winnerKey,
        ...acceptedQuote(0),
      },
    );
    assert.equal(replayAfterRateChange.kind, "IDEMPOTENT");
    if (replayAfterRateChange.kind === "IDEMPOTENT")
      assert.equal(replayAfterRateChange.booking.id, created.booking.id);

    await db.placeCapability.update({ where: { id: capabilityId }, data: { status: "PENDING" } });
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "40707048-0411-4d3f-ac8a-43314e5ad859",
        ...acceptedQuote(0),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_RESOURCE_NOT_FOUND",
    );

    const unpaidBooking = await db.pitchBooking.findFirstOrThrow({
      where: {
        resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] },
        status: "ACTIVE",
        paymentStatus: "UNPAID",
        quotedPriceMinor: { gt: 0 },
      },
      select: { id: true },
    });
    let allowRevocationCommit!: () => void;
    let reportOwnershipRevoked!: () => void;
    const revocationCommit = new Promise<void>((resolve) => {
      allowRevocationCommit = resolve;
    });
    const ownershipRevoked = new Promise<void>((resolve) => {
      reportOwnershipRevoked = resolve;
    });
    let revocationBackendPid = 0;
    const revokeOwner = db.$transaction(async (tx) => {
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
        SELECT pg_backend_pid() AS pid
      `);
      revocationBackendPid = backend!.pid;
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Place" WHERE "id" = ${place.id} FOR UPDATE
      `);
      await tx.placeOwnership.update({
        where: { placeId_userId: { placeId: place.id, userId: owner.id } },
        data: { revokedAt: new Date() },
      });
      reportOwnershipRevoked();
      await revocationCommit;
    });
    await ownershipRevoked;
    const confirmation = service.confirmPaymentReceipt(owner.id, unpaidBooking.id);
    let waitingForPlaceLock = false;
    const waitUntil = Date.now() + 3_000;
    while (!waitingForPlaceLock && Date.now() < waitUntil) {
      const [activity] = await db.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*) AS count
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND ${revocationBackendPid} = ANY(pg_blocking_pids(pid))
      `);
      waitingForPlaceLock = Number(activity?.count ?? 0) > 0;
      if (!waitingForPlaceLock) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    allowRevocationCommit();
    await revokeOwner;
    assert.ok(waitingForPlaceLock, "payment confirmation waits on the canonical Place owner lock");
    await assert.rejects(
      confirmation,
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_NOT_FOUND",
    );
    assert.equal(
      (await db.pitchBooking.findUniqueOrThrow({ where: { id: unpaidBooking.id } })).paymentStatus,
      "UNPAID",
    );
  } finally {
    await db.auditLog.deleteMany({
      where: { actorUserId: { in: [owner.id, firstBooker.id, secondBooker.id] } },
    });
    await db.userNotification.deleteMany({
      where: { recipientUserId: { in: [firstBooker.id, secondBooker.id] } },
    });
    const fixtureBookings = await db.pitchBooking.findMany({
      where: { resourceId: { in: [freeResource.id, paidResource.id, independentResource.id] } },
      select: { id: true },
    });
    await db.auditLog.deleteMany({
      where: {
        entityType: "PitchBooking",
        entityId: { in: fixtureBookings.map((item) => item.id) },
      },
    });
    await db.outboxEvent.deleteMany({
      where: { aggregateId: { in: fixtureBookings.map((item) => item.id) } },
    });
    await db.pitchBooking.deleteMany({
      where: {
        resourceId: {
          in: [freeResource.id, paidResource.id, independentResource.id, concurrencyResource.id],
        },
      },
    });
    await db.pitchScheduleBlock.deleteMany({
      where: {
        resourceId: {
          in: [freeResource.id, paidResource.id, independentResource.id, concurrencyResource.id],
        },
      },
    });
    await db.pitchRateRule.deleteMany({
      where: {
        resourceId: {
          in: [freeResource.id, paidResource.id, independentResource.id, concurrencyResource.id],
        },
      },
    });
    await db.pitchResourceSchedule.deleteMany({
      where: {
        resourceId: {
          in: [freeResource.id, paidResource.id, independentResource.id, concurrencyResource.id],
        },
      },
    });
    await db.pitchResource.deleteMany({
      where: {
        id: {
          in: [freeResource.id, paidResource.id, independentResource.id, concurrencyResource.id],
        },
      },
    });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, admin.id, firstBooker.id, secondBooker.id] } },
    });
  }
});
