import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { VenuesService } from "../apps/api/src/modules/venues/application/venues.service.js";
import { PrismaVenuePlacesReader } from "../apps/api/src/modules/places/infrastructure/prisma-venue-places.reader.js";
import { writeVenueBookingNotification } from "../apps/api/src/modules/notifications/infrastructure/venue-booking-notification.writer.js";
import { venueBookingWhistleAccess } from "../apps/api/src/modules/venues/http/venue-booking-whistle.js";
import { readVenueBookingWhistleParties } from "../apps/api/src/bootstrap/venue-booking-whistle.js";

const db = getDatabaseClient();

test("booking Whistle refuses with 404/409 and stops telling a revoked manager", async () => {
  const [owner, reviewer, customer, outsider] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: "whistle-" + crypto.randomUUID(),
      name: "Whistle venue",
      address: "Fixture street",
      city: "Tunis",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner!.id,
      ownerships: { create: { userId: owner!.id, verifiedByUserId: reviewer!.id } },
    },
  });
  const listing = await db.venueListing.create({
    data: {
      publisherUserId: owner!.id,
      placeId: place.id,
      kind: "RENTAL",
      title: "Court",
      activityId: "padel",
      published: true,
      details: {},
    },
  });
  const booking = await db.venueBooking.create({
    data: {
      listingId: listing.id,
      userId: customer!.id,
      quoteId: crypto.randomUUID(),
      idempotencyKey: crypto.randomUUID(),
      resourceKey: "court",
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 90_000_000),
      quantity: 1,
      status: "CONFIRMED",
      paymentMethod: "CASH",
      expiresAt: new Date(Date.now() + 86_400_000),
      details: {
        listingTitle: "Court",
        optionName: "Court",
        timezone: "Africa/Tunis",
        units: 1,
        currency: "TND",
        totalMinor: 1000,
        lines: [],
        instructions: "",
        notes: "",
        contactPhone: "+21612345678",
        guestAnswers: {},
      },
    },
  });
  const service = venueBookingWhistleAccess(
    new VenuesService(db, new PrismaVenuePlacesReader(), writeVenueBookingNotification),
  );
  const recipients = (userId: string) =>
    db.$transaction((tx) => service.bookingWhistleRecipients(tx, userId, booking.id));
  try {
    await assert.rejects(service.requireBookingWhistle(outsider!.id, booking.id, "read"), {
      statusCode: 404,
    });
    await assert.rejects(service.requireBookingWhistle(customer!.id, "missing", "post"), {
      statusCode: 404,
    });
    assert.deepEqual(await recipients(customer!.id), [owner!.id]);
    assert.deepEqual(await recipients(owner!.id), [customer!.id]);

    await db.placeOwnership.updateMany({
      where: { placeId: place.id },
      data: { revokedAt: new Date() },
    });
    await assert.rejects(recipients(owner!.id), { statusCode: 404 });
    assert.deepEqual(await recipients(customer!.id), []);
    const parties = await db.$transaction((tx) => readVenueBookingWhistleParties(tx, booking.id));
    assert.deepEqual(parties?.managerIds, []);

    await db.venueBooking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
    await assert.rejects(service.requireBookingWhistle(customer!.id, booking.id, "post"), {
      statusCode: 409,
    });
    await assert.rejects(recipients(customer!.id), { statusCode: 409 });
  } finally {
    await db.venueBooking.deleteMany({ where: { listingId: listing.id } });
    await db.venueListing.delete({ where: { id: listing.id } });
    await db.placeOwnership.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
  }
});
