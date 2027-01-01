import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import {
  venueListingInputSchema,
  venueGuestQuestions,
  type VenueListing,
} from "@hooma/contracts/venues";
import { VenuesService } from "../apps/api/src/modules/venues/application/venues.service.js";
import { PrismaVenuePlacesReader } from "../apps/api/src/modules/places/infrastructure/prisma-venue-places.reader.js";
import { writeVenueBookingNotification } from "../apps/api/src/modules/notifications/infrastructure/venue-booking-notification.writer.js";

const db = getDatabaseClient();

test("gym credits and class packages use confirmed booking facts, authorized redemption and one capacity writer", async () => {
  const accounts = await Promise.all(Array.from({ length: 4 }, () => db.user.create({ data: {} })));
  const [owner, reviewer, customer, outsider] = accounts;
  assert.ok(owner && reviewer && customer && outsider);
  const place = await db.place.create({
    data: {
      slug: "credit-" + crypto.randomUUID(),
      name: "Credit test venue",
      address: "Fixture street",
      city: "Tunis",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      phone: "+21612345678",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: reviewer.id } },
    },
  });
  let clock = new Date("2030-03-01T10:00:00Z");
  const service = new VenuesService(
    db,
    new PrismaVenuePlacesReader(),
    writeVenueBookingNotification,
    () => clock,
  );
  const listingIds: string[] = [];
  const date = "2030-03-04";
  async function buy(listing: VenueListing, bundle = false) {
    const optionId = listing.options[0]!.id;
    const slots = await service.availability(listing.id, { optionId, date, quantity: 1, units: 1 });
    const slot = slots.find(({ available }) => available);
    assert.ok(slot);
    const quote = await service.quote(listing.id, {
      optionId,
      startsAt: slot.startsAt,
      units: 1,
      quantity: 1,
      extraIds: [],
      ...(bundle ? { bundle: true } : {}),
    });
    const questions = venueGuestQuestions(listing, []);
    const guestAnswers = Object.fromEntries(
      [...questions.session, ...questions.equipment].map((question) => [
        question.id,
        question.options?.[0] ??
          (question.min !== undefined || question.max !== undefined
            ? (question.min ?? 1)
            : "Fixture answer"),
      ]),
    );
    const { booking } = await service.book(customer!.id, listing.id, {
      quoteId: quote.id,
      idempotencyKey: crypto.randomUUID(),
      paymentMethod: "CASH",
      notes: "",
      contactPhone: "+21612345678",
      guestAnswers,
    });
    const confirmed = await service.updateBooking(owner!.id, booking.id, {
      revision: booking.revision,
      status: "CONFIRMED",
    });
    return { booking: confirmed, quote };
  }
  try {
    const gymResource = crypto.randomUUID();
    const gym = await service.create(
      owner.id,
      venueListingInputSchema.parse({
        kind: "GYM",
        placeId: place.id,
        title: "Test gym",
        description: "",
        activityId: "gym-commercial-gym",
        attributes: {
          "access-window": "Off-peak",
          "access-from": "10:00",
          "access-until": "16:00",
        },
        resources: [{ id: gymResource, name: "Gym", capacity: 1, exclusive: false }],
        options: [
          {
            id: crypto.randomUUID(),
            resourceId: gymResource,
            name: "Two visit pass",
            unit: "VISIT_PACK",
            catalogueUnit: "MULTI_ENTRY_PACK",
            durationMinutes: 43200,
            includedVisits: 2,
            maxUnits: 1,
            minQuantity: 1,
            maxQuantity: 1,
            priceMinor: 1000,
            rateBasis: "PERSON",
          },
        ],
        schedules: Array.from({ length: 7 }, (_, weekday) => ({
          resourceId: gymResource,
          weekday,
          startMinute: 540,
          endMinute: 1080,
        })),
        currency: "TND",
        paymentMethods: ["CASH"],
        instructions: "",
        published: true,
      }),
    );
    listingIds.push(gym.id);
    const { booking: pass } = await buy(gym);
    assert.equal(pass.credit?.remaining, 2);
    assert.ok(
      (
        await service.availability(gym.id, {
          optionId: gym.options[0]!.id,
          date,
          quantity: 1,
          units: 1,
        })
      ).some(({ available }) => available),
      "another gym plan is not a continuously reserved room",
    );
    clock = new Date("2030-03-04T08:30:00Z");
    await assert.rejects(
      service.recordGymVisit(owner.id, pass.id, {
        revision: pass.revision,
        idempotencyKey: "early",
      }),
    );
    clock = new Date("2030-03-04T10:00:00Z");
    await assert.rejects(
      service.recordGymVisit(outsider.id, pass.id, {
        revision: pass.revision,
        idempotencyKey: "foreign",
      }),
    );
    const first = await service.recordGymVisit(owner.id, pass.id, {
      revision: pass.revision,
      idempotencyKey: "visit-1",
    });
    assert.equal(first.credit?.remaining, 1);
    assert.equal(
      (
        await service.recordGymVisit(owner.id, pass.id, {
          revision: pass.revision,
          idempotencyKey: "visit-1",
        })
      ).credit?.remaining,
      1,
    );
    const race = await Promise.allSettled(
      ["visit-2", "visit-3"].map((idempotencyKey) =>
        service.recordGymVisit(owner.id, pass.id, { revision: first.revision, idempotencyKey }),
      ),
    );
    assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await service.booking(customer.id, pass.id)).booking.credit?.remaining, 0);

    clock = new Date("2030-03-01T10:00:00Z");
    const classResource = crypto.randomUUID();
    const lesson = await service.create(
      owner.id,
      venueListingInputSchema.parse({
        kind: "CLASS",
        placeId: null,
        delivery: "ARRANGED",
        standaloneLocation: { timezone: "Africa/Tunis" },
        title: "Test class",
        description: "",
        activityId: "class-vinyasa-yoga",
        attributes: { "bundle-size": "5 classes", "bundle-discount": 20 },
        resources: [{ id: classResource, name: "Class", capacity: 4, exclusive: false }],
        options: [
          {
            id: crypto.randomUUID(),
            resourceId: classResource,
            name: "Lesson",
            unit: "SESSION",
            catalogueUnit: "SLOT_60M",
            durationMinutes: 60,
            maxUnits: 2,
            minQuantity: 1,
            maxQuantity: 4,
            priceMinor: 1000,
            rateBasis: "PERSON",
          },
        ],
        schedules: Array.from({ length: 7 }, (_, weekday) => ({
          resourceId: classResource,
          weekday,
          startMinute: 540,
          endMinute: 1080,
        })),
        currency: "TND",
        paymentMethods: ["CASH"],
        instructions: "",
        published: true,
      }),
    );
    listingIds.push(lesson.id);
    const { booking: pack, quote } = await buy(lesson, true);
    assert.equal(quote.totalMinor, 4000);
    assert.equal(pack.credit?.remaining, 4);
    await assert.rejects(service.classCreditAvailability(outsider.id, pack.id, "2030-03-05"));
    await assert.rejects(
      service.quote(lesson.id, {
        optionId: lesson.options[0]!.id,
        startsAt: pack.startsAt,
        quantity: 1,
        units: 1,
        extraIds: [],
        creditSourceId: pack.id,
      }),
    );
    const { slots } = await service.classCreditAvailability(customer.id, pack.id, "2030-03-05");
    const start = slots.find(({ available }) => available)!.startsAt;
    const followup = await service.reserveClassCredit(customer.id, pack.id, {
      startsAt: start,
      idempotencyKey: "class-credit-1",
    });
    assert.equal(followup.booking.totalMinor, 0);
    assert.equal(followup.booking.creditSourceId, pack.id);
    assert.equal((await service.booking(customer.id, pack.id)).booking.credit?.remaining, 3);
    assert.equal(
      (
        await service.reserveClassCredit(customer.id, pack.id, {
          startsAt: start,
          idempotencyKey: "class-credit-1",
        })
      ).booking.id,
      followup.booking.id,
    );
    await service.updateBooking(customer.id, followup.booking.id, {
      revision: followup.booking.revision,
      status: "CANCELLED",
    });
    assert.equal((await service.booking(customer.id, pack.id)).booking.credit?.remaining, 4);
    for (const day of ["2030-03-06", "2030-03-07", "2030-03-08"]) {
      const available = await service.classCreditAvailability(customer.id, pack.id, day);
      await service.reserveClassCredit(customer.id, pack.id, {
        startsAt: available.slots.find(({ available }) => available)!.startsAt,
        idempotencyKey: "class-" + day,
      });
    }
    assert.equal((await service.booking(customer.id, pack.id)).booking.credit?.remaining, 1);
    const finalSlots = await service.classCreditAvailability(customer.id, pack.id, "2030-03-09");
    const candidates = finalSlots.slots.filter(({ available }) => available).slice(0, 2);
    assert.equal(candidates.length, 2);
    const lastCredit = await Promise.allSettled(
      candidates.map(({ startsAt }, index) =>
        service.reserveClassCredit(customer.id, pack.id, {
          startsAt,
          idempotencyKey: "last-" + index,
        }),
      ),
    );
    assert.equal(lastCredit.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal((await service.booking(customer.id, pack.id)).booking.credit?.remaining, 0);
  } finally {
    const ids = (
      await db.venueBooking.findMany({
        where: { listingId: { in: listingIds } },
        select: { id: true },
      })
    ).map(({ id }) => id);
    await db.venueGymVisit.deleteMany({ where: { bookingId: { in: ids } } });
    await db.venueBookingChange.deleteMany({ where: { bookingId: { in: ids } } });
    await db.venueChangeRequest.deleteMany({ where: { bookingId: { in: ids } } });
    await db.venueBooking.deleteMany({
      where: { listingId: { in: listingIds }, creditSourceId: { not: null } },
    });
    await db.venueBooking.deleteMany({ where: { listingId: { in: listingIds } } });
    await db.venueQuote.deleteMany({ where: { listingId: { in: listingIds } } });
    await db.venueListing.deleteMany({ where: { id: { in: listingIds } } });
    await db.place.delete({ where: { id: place.id } });
    await db.userNotification.deleteMany({
      where: { recipientUserId: { in: accounts.map(({ id }) => id) } },
    });
    await db.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } });
  }
});
