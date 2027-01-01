import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { venueListingInputSchema, venueGuestQuestions } from "@hooma/contracts/venues";
import { VenuesService } from "../apps/api/src/modules/venues/application/venues.service.js";
import { PrismaVenuePlacesReader } from "../apps/api/src/modules/places/infrastructure/prisma-venue-places.reader.js";
import { writeVenueBookingNotification } from "../apps/api/src/modules/notifications/infrastructure/venue-booking-notification.writer.js";

const db = getDatabaseClient();

test("Open Match reserves the organizer-paid total once, serializes joins, and shares only to authorized groups", async () => {
  const accounts = await Promise.all(Array.from({ length: 6 }, () => db.user.create({ data: {} })));
  const [owner, reviewer, organizer, first, second, third] = accounts;
  assert.ok(owner && reviewer && organizer && first && second && third);
  const users = accounts.map(({ id }) => id);
  const place = await db.place.create({
    data: {
      slug: "venue-open-" + crypto.randomUUID(),
      name: "Venue open match fixture",
      address: "Fixture street",
      city: "Tunis",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      phone: "+21612345678",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner!.id,
      ownerships: { create: { userId: owner!.id, verifiedByUserId: reviewer!.id } },
    },
  });
  const now = () => new Date("2030-03-01T10:00:00Z");
  const target = { targetType: "COMMUNITY" as const, targetId: "fixture-community" };
  const service = new VenuesService(
    db,
    new PrismaVenuePlacesReader(),
    writeVenueBookingNotification,
    now,
    {
      async isMember(userId, type, id) {
        return (
          type === target.targetType &&
          id === target.targetId &&
          [organizer!.id, first!.id].includes(userId)
        );
      },
    },
    {
      async findByUserIds(ids) {
        return ids.map((userId) => ({
          userId,
          username: `user-${userId}`,
          displayName: null,
          photoUrl: null,
        }));
      },
      async findByUsername() {
        return null;
      },
    },
  );
  let listingId: string | undefined;
  try {
    const resourceId = "court-" + crypto.randomUUID();
    const optionId = "offer-" + crypto.randomUUID();
    const date = "2030-03-04";
    const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
    const input = venueListingInputSchema.parse({
      kind: "RENTAL",
      placeId: place.id,
      title: "Padel test",
      description: "Fixture",
      activityId: "rental-padel",
      attributes: { "singles-or-doubles": "Both" },
      amenities: [],
      resources: [{ id: resourceId, name: "Court", capacity: 4, exclusive: false }],
      options: [
        {
          id: optionId,
          resourceId,
          name: "60 minutes",
          unit: "SESSION",
          catalogueUnit: "SLOT_60M",
          durationMinutes: 60,
          maxUnits: 2,
          minQuantity: 1,
          maxQuantity: 4,
          priceMinor: 5000,
          rateBasis: "PERSON",
        },
      ],
      schedules: [{ resourceId, weekday, startMinute: 540, endMinute: 1020 }],
      blackoutDates: [],
      extras: [],
      currency: "TND",
      paymentMethods: ["CASH"],
      instructions: "",
      published: true,
    });
    const listing = await service.create(owner!.id, input);
    listingId = listing.id;
    assert.ok(
      (
        await service.availabilityDays(listing.id, {
          optionId,
          date,
          quantity: 4,
          units: 1,
          days: 7,
        })
      ).includes(date),
    );
    const slots = await service.availability(listing.id, { optionId, date, quantity: 4, units: 1 });
    const slot = slots.find(({ available }) => available);
    assert.ok(slot);
    const quote = await service.quote(listing.id, {
      optionId,
      startsAt: slot.startsAt,
      quantity: 4,
      units: 1,
      extraIds: [],
      openSpots: 2,
    });
    assert.equal(quote.totalMinor, 20_000);
    const guestQuestion = venueGuestQuestions(listing, []).session[0]!;
    const { booking } = await service.book(organizer!.id, listing.id, {
      quoteId: quote.id,
      idempotencyKey: crypto.randomUUID(),
      paymentMethod: "CASH",
      notes: "",
      contactPhone: "+21612345678",
      guestAnswers: { [guestQuestion.id]: "Doubles" },
    });
    assert.equal(booking.quantity, 4);
    assert.equal(booking.totalMinor, 20_000);
    assert.equal(booking.openMatch?.spotLimit, 2);
    assert.equal(
      (await service.openMatches(listing.id)).matches.length,
      0,
      "pending bookings are not advertised as joinable",
    );
    const confirmed = await service.updateBooking(owner!.id, booking.id, {
      revision: booking.revision,
      status: "CONFIRMED",
    });
    const extension = await service.previewBookingExtension(organizer!.id, booking.id, {
      revision: confirmed.revision,
      additionalUnits: 1,
    });
    assert.equal(extension.addedMinor, 20_000);
    assert.equal(extension.totalMinor, 40_000);
    const unchanged = await service.booking(organizer!.id, booking.id);
    assert.equal(unchanged.booking.counterpart?.username, `user-${owner!.id}`);
    assert.equal(
      (await service.booking(owner!.id, booking.id)).booking.counterpart?.username,
      `user-${organizer!.id}`,
    );
    assert.equal(
      (await service.bookings(organizer!.id, { scope: "customer" })).bookings[0]?.counterpart
        ?.username,
      `user-${owner!.id}`,
    );
    assert.equal(unchanged.booking.revision, confirmed.revision);
    await assert.rejects(
      () =>
        service.previewBookingExtension(first!.id, booking.id, {
          revision: confirmed.revision,
          additionalUnits: 1,
        }),
      /Booking not found/,
    );
    await assert.rejects(
      () =>
        service.requestBookingChange(organizer!.id, booking.id, {
          kind: "EXTENSION",
          revision: confirmed.revision,
          additionalUnits: 1,
          expectedTotalMinor: 1,
          expectedEndsAt: extension.endsAt,
        }),
      /proposed extension has changed/i,
    );

    assert.equal(confirmed.status, "CONFIRMED");
    await service.shareOpenMatch(organizer!.id, booking.id, { ...target, shared: true });
    const sharedCard = (await service.communityOpenMatches(first!.id, target)).matches[0]!;
    assert.equal(sharedCard.remaining, 2);
    for (const privateKey of [
      "contactPhone",
      "notes",
      "guestAnswers",
      "paymentMethod",
      "requests",
      "userId",
    ]) {
      assert.ok(!(privateKey in sharedCard));
    }
    const publicCard = (await service.openMatches(listing.id)).matches[0]!;
    for (const privateKey of [
      "contactPhone",
      "notes",
      "guestAnswers",
      "paymentMethod",
      "requests",
      "userId",
    ]) {
      assert.ok(!(privateKey in publicCard));
    }

    await assert.rejects(service.communityOpenMatches(third!.id, target));
    await assert.rejects(service.joinOpenMatch(organizer!.id, booking.id, {}));
    const joined = await Promise.allSettled(
      [first!, second!, third!].map(({ id }) => service.joinOpenMatch(id, booking.id, {})),
    );
    assert.equal(joined.filter(({ status }) => status === "fulfilled").length, 2);
    const after = await service.booking(organizer!.id, booking.id);
    assert.equal(after.booking.quantity, 4);
    assert.equal(after.booking.totalMinor, 20_000);
    assert.equal(after.booking.openMatch?.joined, 2);
    assert.equal(after.booking.openMatch?.remaining, 0);
    assert.equal((await service.openMatches(listing.id)).matches.length, 0);
    const winner = [first!, second!, third!].find((_, i) => joined[i]?.status === "fulfilled")!;
    const rejected = [first!, second!, third!].find((_, i) => joined[i]?.status === "rejected")!;
    await service.joinOpenMatch(winner.id, booking.id, {}); // idempotent
    await service.leaveOpenMatch(winner.id, booking.id);
    await service.joinOpenMatch(rejected.id, booking.id, {});
    const final = await service.booking(organizer!.id, booking.id);
    assert.equal(final.booking.totalMinor, quote.totalMinor);
    assert.equal(final.booking.openMatch?.joined, 2);
    assert.equal(
      (await service.openMatchParticipantAnswers(owner!.id, booking.id)).participants.length,
      2,
    );
    await assert.rejects(service.openMatchParticipantAnswers(rejected.id, booking.id));
    await service.updateOpenMatch(organizer!.id, booking.id, {
      revision: final.booking.revision,
      spots: 2,
      open: false,
    });
    assert.equal((await service.communityOpenMatches(first!.id, target)).matches.length, 0);
    await assert.rejects(
      service.booking(rejected!.id, booking.id),
      "joining users cannot read the private booking record",
    );
    const closing = await service.booking(organizer!.id, booking.id);
    await service.updateBooking(organizer!.id, booking.id, {
      revision: closing.booking.revision,
      status: "CANCELLED",
    });
    await assert.rejects(
      service.joinOpenMatch(winner!.id, booking.id, {}),
      "no join after committed cancellation",
    );
    assert.equal((await service.openMatches(listing.id)).matches.length, 0);
  } finally {
    if (listingId) {
      const ids = (
        await db.venueBooking.findMany({ where: { listingId }, select: { id: true } })
      ).map(({ id }) => id);
      await db.venueOpenMatchShare.deleteMany({ where: { bookingId: { in: ids } } });
      await db.venueOpenMatchParticipant.deleteMany({ where: { bookingId: { in: ids } } });
      await db.venueOpenMatch.deleteMany({ where: { bookingId: { in: ids } } });
      await db.venueChangeRequest.deleteMany({ where: { bookingId: { in: ids } } });
      await db.venueBookingChange.deleteMany({ where: { bookingId: { in: ids } } });
      await db.venueBooking.deleteMany({ where: { listingId } });
      await db.venueQuote.deleteMany({ where: { listingId } });
      await db.venueListing.delete({ where: { id: listingId } });
    }
    await db.userNotification.deleteMany({ where: { recipientUserId: { in: users } } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
});
