import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";

const db = getDatabaseClient();

test("Pitch booking reads authorize customer and verified owners, protect customer identity, and paginate", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, verifier, customer, unrelated] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-booking-read-${suffix}`,
      name: `Pitch Booking Read ${suffix}`,
      address: "10 Read Road",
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
          summary: "Booking read fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: verifier.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Read field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  await db.userPresentation.create({
    data: { userId: customer.id, username: `reader_${suffix}`, displayName: "Read Customer" },
  });
  const starts = [
    new Date("2032-03-01T10:00:00.000Z"),
    new Date("2032-03-02T10:00:00.000Z"),
    new Date("2032-03-03T10:00:00.000Z"),
    new Date("2032-03-04T10:00:00.000Z"),
  ];
  const bookings = await Promise.all(
    starts.map((startsAt, index) =>
      db.pitchBooking.create({
        data: {
          resourceId: resource.id,
          bookedByUserId: customer.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 60 * 60_000),
          durationMinutes: 60,
          quotedPriceMinor: index >= 2 ? 5_000 : 0,
          quotedCurrency: "TND",
          paymentMethod: index >= 2 ? "PAY_BY_PHONE" : null,
          paymentStatus: index === 2 ? "PAID" : index === 3 ? "UNPAID" : "NOT_REQUIRED",
          idempotencyKey: `554db93c-6c1e-4db1-a8a8-${String(index).padStart(12, "0")}`,
          status: index === 0 ? "CANCELLED" : "ACTIVE",
          callbackPhone: "+21620123456",
          confirmedAt: index === 1 || index === 2 ? new Date("2032-02-01T00:00:00.000Z") : null,
        },
      }),
    ),
  );
  const service = new PitchBookingService(
    new PrismaPitchBookingRepository(
      db,
      new PrismaAuditWriter(db),
      new PrismaEventPitchLinkReader(db),
    ),
  );

  try {
    const firstPage = await service.listMyBookings(customer.id, { limit: 2 });
    assert.deepEqual(
      firstPage.items.map((item) => item.id),
      [bookings[3]!.id, bookings[2]!.id],
    );
    assert.equal(firstPage.nextCursor, bookings[2]!.id);
    assert.equal(firstPage.items[0]?.viewerRole, "CUSTOMER");
    assert.equal(firstPage.items[0]?.customer, null);

    const secondPage = await service.listMyBookings(customer.id, {
      limit: 2,
      cursor: firstPage.nextCursor!,
    });
    assert.deepEqual(
      secondPage.items.map((item) => item.id),
      [bookings[1]!.id, bookings[0]!.id],
    );
    assert.equal(secondPage.nextCursor, null);

    const ownerPage = await service.listPlaceBookings(owner.id, place.id, { limit: 2 });
    assert.equal(ownerPage.items[0]?.viewerRole, "OWNER");
    assert.deepEqual(ownerPage.items[0]?.customer, {
      username: `reader_${suffix}`,
      displayName: "Read Customer",
      photoUrl: null,
    });

    const ownerDetail = await service.getBookingForViewer(owner.id, bookings[3]!.id);
    assert.equal(ownerDetail.customer?.displayName, "Read Customer");
    assert.equal(ownerDetail.paymentMethod, "PAY_BY_PHONE");
    assert.equal(ownerDetail.paymentStatus, "UNPAID");
    assert.deepEqual(ownerDetail.allowedActions, [
      "CONFIRM_BOOKING",
      "MARK_PAID",
      "CANCEL_BOOKING",
    ]);
    const unpaidCustomerDetail = await service.getBookingForViewer(customer.id, bookings[3]!.id);
    assert.equal(unpaidCustomerDetail.viewerRole, "CUSTOMER");
    assert.equal(unpaidCustomerDetail.allowedActions.includes("FIND_PLAYERS"), false);

    const customerDetail = await service.getBookingForViewer(customer.id, bookings[2]!.id);
    assert.equal(customerDetail.viewerRole, "CUSTOMER");
    assert.equal(customerDetail.customer, null);
    assert.equal(customerDetail.paymentMethod, "PAY_BY_PHONE");
    assert.equal(customerDetail.paymentStatus, "PAID");
    assert.deepEqual(customerDetail.allowedActions, ["CANCEL_BOOKING", "FIND_PLAYERS"]);
    const freeCustomerDetail = await service.getBookingForViewer(customer.id, bookings[1]!.id);
    assert.deepEqual(freeCustomerDetail.allowedActions, ["CANCEL_BOOKING", "FIND_PLAYERS"]);
    const cancelledCustomerDetail = await service.getBookingForViewer(customer.id, bookings[0]!.id);
    assert.equal(cancelledCustomerDetail.allowedActions.includes("FIND_PLAYERS"), false);
    await assert.rejects(
      service.getBookingForViewer(unrelated.id, bookings[2]!.id),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_NOT_FOUND",
    );
    await assert.rejects(
      service.listPlaceBookings(unrelated.id, place.id, { limit: 2 }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "PITCH_BOOKING_NOT_FOUND",
    );
  } finally {
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, verifier.id, customer.id, unrelated.id] } },
    });
  }
});
