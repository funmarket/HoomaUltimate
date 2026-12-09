import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, Prisma } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";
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
import {
  PITCH_BOOKING_CANCELLED_TOPIC,
  PITCH_BOOKING_CREATED_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import { closeEndedPitchBookings } from "../apps/worker/src/pitch/pitch-booking-close.js";
import {
  createPitchBookingCancelledNotificationHandler,
  createPitchBookingCreatedNotificationHandler,
} from "../apps/worker/src/notifications/pitch-booking-lifecycle-notification.js";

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
    new PrismaPitchBookingRepository(
      db,
      new PrismaAuditWriter(db),
      new PrismaEventPitchLinkReader(db),
    ),
    () => new Date("2030-03-01T00:00:00Z"),
  );
  // The race scenarios below make the winner random; settle holds (the venue confirmed them) so the
  // three-unconfirmed-holds guard, proven in the lifecycle suite, never decides this test.
  const settleHolds = () =>
    db.pitchBooking.updateMany({
      where: {
        bookedByUserId: { in: [firstBooker.id, secondBooker.id] },
        status: "ACTIVE",
        confirmedAt: null,
      },
      data: { confirmedAt: new Date("2030-03-01T00:00:00.000Z") },
    });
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
        ...acceptedQuote(0),
      }),
      service.createBooking(secondBooker.id, place.id, freeResource.id, {
        startsAt: bookedAt,
        durationMinutes: 60,
        idempotencyKey: secondKey,
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
    await settleHolds();
    const winnerKey = winnerIsFirstBooker ? firstKey : secondKey;
    const replay = await service.createBooking(winnerUserId, place.id, freeResource.id, {
      startsAt: bookedAt,
      durationMinutes: 60,
      idempotencyKey: winnerKey,
      callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
        ...acceptedQuote(0),
      }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_IDEMPOTENCY_KEY_REUSED",
    );
    const adjacent = await service.createBooking(firstBooker.id, place.id, freeResource.id, {
      startsAt: "2030-03-04T10:00:00.000Z",
      durationMinutes: 60,
      idempotencyKey: "25c1b1a3-d188-45f0-aabc-84e52d2a1191",
      callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
        ...acceptedQuote(0),
      },
    );
    assert.equal(independent.kind, "CREATED");
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, freeResource.id, {
        startsAt: "2030-03-04T11:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "fb53dc12-0a24-41cd-b409-6f8155d9aedc",
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
      callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
      callbackPhone: "+21620123456",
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

    await settleHolds();
    const lifecycleService = new PitchBookingService(
      new PrismaPitchBookingRepository(
        db,
        new PrismaAuditWriter(db),
        new PrismaEventPitchLinkReader(db),
      ),
      () => new Date("2030-03-03T10:00:00.000Z"),
    );
    const bookCash = (
      userId: string,
      resourceId: string,
      startsAt: string,
      idempotencyKey: string,
    ) =>
      lifecycleService.createBooking(userId, place.id, resourceId, {
        startsAt,
        durationMinutes: 60,
        idempotencyKey,
        callbackPhone: "+21620123456",
        paymentMethod: "CASH",
        ...acceptedQuote(1000),
      });
    const gone = (code: string) => (error: unknown) =>
      error instanceof Error && "code" in error && error.code === code;

    // A reservation holds the slot as pending (ACTIVE, not confirmed) and tells the owner.
    const pending = await bookCash(
      firstBooker.id,
      paidResource.id,
      "2030-03-04T10:00:00.000Z",
      "259d768b-877e-426a-b3ef-57f18bf6cf3d",
    );
    assert.equal(pending.kind, "CREATED");
    assert.ok(pending.kind === "CREATED");
    const pendingRow = await db.pitchBooking.findUniqueOrThrow({
      where: { id: pending.booking.id },
    });
    assert.equal(pendingRow.status, "ACTIVE");
    assert.equal(pendingRow.confirmedAt, null, "a new reservation awaits the venue");
    assert.equal(pendingRow.callbackPhone, "+21620123456");
    const createdEvent = await db.outboxEvent.findFirstOrThrow({
      where: { topic: PITCH_BOOKING_CREATED_TOPIC, aggregateId: pending.booking.id },
    });
    const notifyCreated = createPitchBookingCreatedNotificationHandler(db);
    const createdWorkerEvent = {
      id: createdEvent.id,
      topic: createdEvent.topic,
      payload: createdEvent.payload,
    };
    await notifyCreated(createdWorkerEvent);
    await notifyCreated(createdWorkerEvent);
    assert.equal(
      await db.userNotification.count({
        where: {
          type: "PITCH_BOOKING_CREATED",
          contextId: pending.booking.id,
          recipientUserId: owner.id,
        },
      }),
      1,
      "outbox retries create one owner notification",
    );

    // Only the venue owner confirms; confirmation is not payment.
    await assert.rejects(
      lifecycleService.confirmBooking(firstBooker.id, pending.booking.id),
      gone("PITCH_BOOKING_NOT_FOUND"),
      "the customer cannot confirm their own reservation",
    );
    assert.equal(
      (await lifecycleService.confirmBooking(owner.id, pending.booking.id)).kind,
      "CONFIRMED",
    );
    const confirmedRow = await db.pitchBooking.findUniqueOrThrow({
      where: { id: pending.booking.id },
    });
    assert.ok(confirmedRow.confirmedAt);
    assert.equal(confirmedRow.confirmedByUserId, owner.id);
    assert.equal(confirmedRow.paymentStatus, "UNPAID", "confirmation never marks payment");
    await assert.rejects(
      lifecycleService.confirmBooking(owner.id, pending.booking.id),
      gone("PITCH_BOOKING_NOT_CONFIRMABLE"),
      "confirmation is not repeatable",
    );

    // Confirm and cancel race: exactly one terminal outcome is committed.
    const racing = await bookCash(
      secondBooker.id,
      paidResource.id,
      "2030-03-04T11:00:00.000Z",
      "178fe748-4203-42ca-81f7-9d9407ae1bf5",
    );
    assert.equal(racing.kind, "CREATED");
    assert.ok(racing.kind === "CREATED");
    const race = await Promise.allSettled([
      lifecycleService.confirmBooking(owner.id, racing.booking.id),
      lifecycleService.cancelBooking(secondBooker.id, racing.booking.id, {}),
    ]);
    const racedRow = await db.pitchBooking.findUniqueOrThrow({ where: { id: racing.booking.id } });
    assert.equal(
      race[1].status,
      "fulfilled",
      "the customer can cancel before or after confirmation",
    );
    assert.equal(racedRow.status, "CANCELLED");
    assert.equal(
      racedRow.confirmedAt !== null,
      race[0].status === "fulfilled",
      "confirmation commits only when it ran before the cancellation",
    );

    // Owner cancels an unreachable customer's pending reservation: slot is released and notified.
    await db.pitchResource.update({
      where: { id: independentResource.id },
      data: { baseRateMinor: 1000 },
    });
    const phoneReservation = await bookCash(
      firstBooker.id,
      independentResource.id,
      "2030-03-04T10:00:00.000Z",
      "f3b5f577-f90a-4e74-9c79-c4f9a6e72a65",
    );
    assert.equal(phoneReservation.kind, "CREATED");
    assert.ok(phoneReservation.kind === "CREATED");
    const cancelledByOwner = await lifecycleService.cancelBooking(
      owner.id,
      phoneReservation.booking.id,
      { reason: "NO_PAYMENT" },
    );
    assert.equal(cancelledByOwner.kind, "CANCELLED");
    const cancelledRow = await db.pitchBooking.findUniqueOrThrow({
      where: { id: phoneReservation.booking.id },
    });
    assert.equal(cancelledRow.status, "CANCELLED");
    assert.ok(cancelledRow.cancelledAt);
    assert.equal(cancelledRow.cancelledByUserId, owner.id);
    await assert.rejects(
      lifecycleService.cancelBooking(owner.id, phoneReservation.booking.id, {}),
      gone("PITCH_BOOKING_NOT_CANCELLABLE"),
      "cancellation is not repeatable",
    );
    assert.equal(
      await db.outboxEvent.count({
        where: { topic: PITCH_SLOT_RELEASED_TOPIC, aggregateId: independentResource.id },
      }),
      1,
      "the released slot reaches availability watchers exactly once",
    );
    const cancelEvent = await db.outboxEvent.findFirstOrThrow({
      where: { topic: PITCH_BOOKING_CANCELLED_TOPIC, aggregateId: phoneReservation.booking.id },
    });
    const notifyCancelled = createPitchBookingCancelledNotificationHandler(db);
    const cancelWorkerEvent = {
      id: cancelEvent.id,
      topic: cancelEvent.topic,
      payload: cancelEvent.payload,
    };
    await notifyCancelled(cancelWorkerEvent);
    await notifyCancelled(cancelWorkerEvent);
    assert.equal(
      await db.userNotification.count({
        where: { type: "PITCH_BOOKING_CANCELLED", contextId: phoneReservation.booking.id },
      }),
      1,
      "outbox retries create one cancellation notification",
    );
    const rebooked = await bookCash(
      secondBooker.id,
      independentResource.id,
      "2030-03-04T10:00:00.000Z",
      "d2ec1fc1-6a47-44f1-b2a0-9d3f0d9ea0a1",
    );
    assert.equal(rebooked.kind, "CREATED", "a cancelled slot is bookable again");
    await db.pitchResource.update({
      where: { id: independentResource.id },
      data: { baseRateMinor: 0 },
    });

    await settleHolds();
    await db.pitchResource.update({ where: { id: paidResource.id }, data: { baseRateMinor: 0 } });
    await assert.rejects(
      service.createBooking(firstBooker.id, place.id, paidResource.id, {
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "c6d3a628-687b-4530-9c51-d1be311064f5",
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
    assert.equal(await db.pitchBooking.count({ where: { resourceId: independentResource.id } }), 3);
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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
        callbackPhone: "+21620123456",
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

    // After the game: confirmed completes, never-confirmed closes as venue-never-confirmed.
    if (rebooked.kind === "CREATED") {
      await db.pitchBooking.update({
        where: { id: rebooked.booking.id },
        data: { confirmedAt: null },
      });
    }
    await closeEndedPitchBookings(db, new Date("2030-03-04T10:30:00.000Z"));
    assert.equal(
      (await db.pitchBooking.findUniqueOrThrow({ where: { id: pending.booking.id } })).status,
      "ACTIVE",
      "a game still in progress is never closed",
    );
    const afterGame = new Date("2030-03-04T12:00:00.000Z");
    await closeEndedPitchBookings(db, afterGame);
    const completedRow = await db.pitchBooking.findUniqueOrThrow({
      where: { id: pending.booking.id },
    });
    assert.equal(completedRow.status, "COMPLETED");
    assert.ok(completedRow.completedAt);
    if (rebooked.kind === "CREATED") {
      const unconfirmedRow = await db.pitchBooking.findUniqueOrThrow({
        where: { id: rebooked.booking.id },
      });
      assert.equal(unconfirmedRow.status, "CANCELLED");
      assert.equal(unconfirmedRow.cancelReason, "VENUE_NEVER_CONFIRMED");
      assert.equal(unconfirmedRow.noShowAt, null, "venue inaction is never a customer no-show");
    }
    assert.deepEqual(
      await closeEndedPitchBookings(db, afterGame),
      { completedBookings: 0, unconfirmedClosedBookings: 0 },
      "repeated closure sweeps do not repeat a terminal transition",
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
