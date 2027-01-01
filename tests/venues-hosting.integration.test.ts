import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import {
  venueGuestQuestions,
  venueListingInputSchema,
  type VenueListing,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { VenuesService } from "../apps/api/src/modules/venues/application/venues.service.js";
import { PrismaVenuePlacesReader } from "../apps/api/src/modules/places/infrastructure/prisma-venue-places.reader.js";
import { writeVenueBookingNotification } from "../apps/api/src/modules/notifications/infrastructure/venue-booking-notification.writer.js";
import { PrismaUserPresentationReader } from "../apps/api/src/modules/identity/infrastructure/prisma-user-presentation.reader.js";

const db = getDatabaseClient();
const date = "2030-03-04";

async function fixture(run: (context: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const context = await setup();
  try {
    await run(context);
  } finally {
    const listings = { placeId: context.placeId };
    const booking = { listing: listings };
    await db.venueOpenMatchParticipant.deleteMany({ where: { match: { booking } } });
    await db.venueOpenMatch.deleteMany({ where: { booking } });
    await db.venueBookingChange.deleteMany({ where: { booking } });
    await db.venueChangeRequest.deleteMany({ where: { booking } });
    await db.venueBooking.deleteMany({ where: booking });
    await db.venueQuote.deleteMany({ where: { listing: listings } });
    await db.venueListing.deleteMany({ where: listings });
    await db.place.delete({ where: { id: context.placeId } });
    const users = { in: context.users };
    await db.userNotification.deleteMany({ where: { recipientUserId: users } });
    await db.userPresentation.deleteMany({ where: { userId: users } });
    await db.user.deleteMany({ where: { id: users } });
  }
}

async function setup() {
  const accounts = await Promise.all(Array.from({ length: 5 }, () => db.user.create({ data: {} })));
  const [owner, instructor, customer, player, reviewer] = accounts.map(({ id }) => id) as [
    string,
    string,
    string,
    string,
    string,
  ];
  const place = await db.place.create({
    data: {
      slug: "venue-host-" + crypto.randomUUID(),
      name: "Hosting fixture",
      address: "Fixture street",
      city: "Tunis",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      phone: "+21612345678",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner,
      ownerships: { create: { userId: owner, verifiedByUserId: reviewer } },
    },
  });
  const clock = { now: new Date("2030-03-01T10:00:00Z") };
  const service = new VenuesService(
    db,
    new PrismaVenuePlacesReader(),
    writeVenueBookingNotification,
    () => clock.now,
    undefined,
    new PrismaUserPresentationReader(db),
  );
  const users = accounts.map(({ id }) => id);
  const notices = (recipientUserId: string, type: string) =>
    db.userNotification.count({ where: { recipientUserId, type: type as never } });

  function listing(kind: "RENTAL" | "CLASS", change: Partial<VenueListingInput> = {}) {
    const resourceId = crypto.randomUUID();
    return venueListingInputSchema.parse({
      kind,
      placeId: place.id,
      title: kind,
      description: "",
      activityId: kind === "RENTAL" ? "rental-padel" : "class-vinyasa-yoga",
      attributes: kind === "RENTAL" ? { "singles-or-doubles": "Both" } : {},
      resources: [
        { id: resourceId, name: "Room " + resourceId.slice(0, 6), capacity: 4, exclusive: true },
      ],
      options: [
        {
          id: crypto.randomUUID(),
          resourceId,
          name: "One hour",
          unit: "SESSION",
          catalogueUnit: "SLOT_60M",
          durationMinutes: 60,
          maxUnits: 2,
          minQuantity: 1,
          maxQuantity: 4,
          priceMinor: 1000,
          rateBasis: kind === "RENTAL" ? "BOOKING" : "PERSON",
        },
      ],
      schedules: Array.from({ length: 7 }, (_, weekday) => ({
        resourceId,
        weekday,
        startMinute: 540,
        endMinute: 1080,
      })),
      currency: "TND",
      paymentMethods: ["CASH"],
      published: true,
      ...change,
    });
  }

  async function book(user: string, target: VenueListing, index = 0, openSpots?: number) {
    const optionId = target.options[0]!.id;
    const quantity = openSpots ? 4 : 1;
    const slots = await service.availability(target.id, { optionId, date, quantity, units: 1 });
    const quote = await service.quote(target.id, {
      optionId,
      startsAt: slots[index]!.startsAt,
      units: 1,
      quantity,
      extraIds: [],
      ...(openSpots ? { openSpots } : {}),
    });
    const questions = venueGuestQuestions(target, []);
    const { booking } = await service.book(user, target.id, {
      quoteId: quote.id,
      idempotencyKey: crypto.randomUUID(),
      paymentMethod: "CASH",
      notes: "",
      contactPhone: "+21612345678",
      guestAnswers: Object.fromEntries(
        [...questions.session, ...questions.equipment].map((question) => [
          question.id,
          question.options?.[0] ?? question.min ?? 1,
        ]),
      ),
    });
    return booking;
  }
  const edit = (target: VenueListing) => venueListingInputSchema.strip().parse(target);
  return {
    service,
    clock,
    users,
    owner,
    instructor,
    customer,
    player,
    placeId: place.id,
    notices,
    listing,
    book,
    edit,
  };
}

test("a class at someone else's Place is public only while its verified owner approves it", () =>
  fixture(async (context) => {
    const { service, owner, instructor, customer, notices, listing, book, edit } = context;
    const lesson = await service.create(instructor, listing("CLASS"));
    assert.equal(lesson.hostApproval, "PENDING");
    assert.equal(await notices(owner, "VENUE_HOST_REQUESTED"), 1);
    await assert.rejects(service.detail(lesson.id), /not found/);
    await assert.rejects(service.hostRequest(customer, lesson.id), /not found/);
    // An unapproved class does not define the Place's spaces.
    assert.equal(
      (await service.placeResources(owner, context.placeId, "RENTAL")).resources.length,
      0,
    );
    const decision = { revision: lesson.revision, status: "APPROVED" as const };
    await assert.rejects(service.decideHostRequest(instructor, lesson.id, decision), /not found/);
    const approved = await service.decideHostRequest(owner, lesson.id, decision);
    assert.equal(approved.listing.hostApproval, "APPROVED");
    assert.equal(await notices(instructor, "VENUE_HOST_DECIDED"), 1);
    const live = await service.detail(lesson.id);
    const first = await book(customer, live);
    assert.equal(first.status, "PENDING");

    // A new price keeps the approval; new hours ask the owner again.
    const dearer = edit(live);
    dearer.options = dearer.options.map((option) => ({ ...option, priceMinor: 2000 }));
    const priced = await service.update(instructor, lesson.id, {
      revision: live.revision,
      listing: dearer,
    });
    assert.equal(priced.hostApproval, "APPROVED");
    const moved = await service.update(instructor, lesson.id, {
      revision: priced.revision,
      listing: {
        ...dearer,
        schedules: dearer.schedules.map((row) => ({ ...row, endMinute: 1200 })),
      },
    });
    assert.equal(moved.hostApproval, "PENDING");
    await assert.rejects(
      service.updateBooking(instructor, first.id, {
        revision: first.revision,
        status: "CONFIRMED",
      }),
      /has not approved/,
    );
    const own = await service.create(owner, listing("CLASS"));
    assert.equal(own.hostApproval, "APPROVED");
  }));

test("requests stop holding a court when they expire, and one customer cannot flood it", () =>
  fixture(async ({ service, clock, owner, customer, listing, book }) => {
    const court = await service.create(owner, listing("RENTAL"));
    const held = [];
    for (let index = 0; index < 3; index += 1) held.push(await book(customer, court, index));
    await assert.rejects(book(customer, court, 3), /earlier requests/);
    const query = { optionId: court.options[0]!.id, date, quantity: 1, units: 1 };
    assert.equal((await service.availability(court.id, query))[0]!.available, false);
    assert.equal(
      (await service.bookings(owner, { scope: "owner" })).bookings[0]!.id,
      held[2]!.id,
      "the newest request is first",
    );
    clock.now = new Date("2030-03-03T10:00:00Z");
    assert.equal((await service.availability(court.id, query))[0]!.available, true);
    assert.equal((await service.booking(customer, held[0]!.id)).booking.status, "EXPIRED");
    await assert.rejects(
      service.updateBooking(owner, held[0]!.id, { revision: 1, status: "CONFIRMED" }),
      /unavailable/,
    );
    assert.deepEqual(
      (await service.bookings(owner, { scope: "owner" })).bookings.map(({ status }) => status),
      ["EXPIRED", "EXPIRED", "EXPIRED"],
    );
    await book(customer, court, 0);
  }));

test("a booking keeps its terms while the owner edits, resizes the same court", () =>
  fixture(async ({ service, owner, customer, placeId, listing, book, edit }) => {
    const court = await service.create(owner, listing("RENTAL"));
    const request = await book(customer, court);
    const confirmed = await service.updateBooking(owner, request.id, {
      revision: request.revision,
      status: "CONFIRMED",
    });
    const next = edit(court);
    const update = (revision: number, change: Partial<VenueListingInput>) =>
      service.update(owner, court.id, { revision, listing: { ...next, ...change } });
    const edited = await update(1, {
      options: next.options.map((option) => ({ ...option, priceMinor: 5000 })),
      blackoutDates: ["2030-05-01"],
    });
    await assert.rejects(update(edited.revision, { blackoutDates: [date] }), /booking/);
    const kept = (await service.booking(customer, confirmed.id)).booking;
    assert.equal(kept.totalMinor, 1000);
    const extension = await service.previewBookingExtension(customer, confirmed.id, {
      revision: kept.revision,
      additionalUnits: 1,
    });
    assert.deepEqual([extension.addedMinor, extension.totalMinor], [5000, 6000]);

    // The owner renames the shared court once, and every listing at the Place follows.
    const second = await service.create(
      owner,
      listing("RENTAL", {
        resources: next.resources,
        options: next.options.map((option) => ({ ...option, id: crypto.randomUUID() })),
        schedules: next.schedules,
      }),
    );
    await service.update(owner, second.id, {
      revision: second.revision,
      listing: {
        ...edit(second),
        resources: [{ ...next.resources[0]!, name: "Centre court", capacity: 6 }],
      },
    });
    assert.equal((await service.detail(court.id)).resources[0]!.name, "Centre court");
    const { resources, canEdit } = await service.placeResources(owner, placeId, "RENTAL");
    assert.deepEqual([resources.length, canEdit], [1, true]);
  }));

test("everyone in an open match hears about it, and a shared link opens only that match", () =>
  fixture(async ({ service, owner, customer, player, notices, listing, book }) => {
    const username = "player" + crypto.randomUUID().slice(0, 8);
    await db.userPresentation.create({
      data: { userId: player, displayName: "Fixture player", username },
    });
    const court = await service.create(owner, listing("RENTAL"));
    const request = await book(customer, court, 0, 2);
    const confirmed = await service.updateBooking(owner, request.id, {
      revision: request.revision,
      status: "CONFIRMED",
    });
    await assert.rejects(service.inviteToOpenMatch(player, request.id, username), /organizer/);
    await assert.rejects(service.inviteToOpenMatch(customer, request.id, "nobody"), /username/);
    await service.inviteToOpenMatch(customer, request.id, "@" + username);
    await assert.rejects(service.inviteToOpenMatch(customer, request.id, username), /already/);
    assert.equal(await notices(player, "VENUE_OPEN_MATCH_INVITED"), 1);
    const shared = await service.openMatch(player, request.id);
    assert.equal(shared.joined, false);
    const answers = Object.fromEntries(
      shared.match.participantQuestions.map((question) => [
        question.id,
        question.options?.[0] ?? question.min ?? 1,
      ]),
    );
    await service.joinOpenMatch(player, request.id, { answers });
    const latest = (await service.booking(customer, request.id)).booking;
    const asked = await service.requestBookingChange(customer, request.id, {
      kind: "EXTENSION",
      additionalUnits: 1,
      revision: latest.revision,
    });
    const longer = await service.decideBookingChange(owner, request.id, asked.requests[0]!.id, {
      revision: asked.revision,
      status: "APPROVED",
    });
    assert.equal(await notices(player, "VENUE_OPEN_MATCH_UPDATED"), 1);
    await service.updateBooking(owner, request.id, {
      revision: longer.revision,
      status: "CANCELLED",
    });
    assert.equal(await notices(player, "VENUE_OPEN_MATCH_UPDATED"), 2);
    assert.equal((await service.openMatch(player, request.id)).match.status, "CANCELLED");
    await assert.rejects(service.booking(player, request.id), /not found/);
    assert.equal(confirmed.status, "CONFIRMED");
  }));

test("sending the same new listing again saves one listing", () =>
  fixture(async ({ service, owner, listing }) => {
    const input = { ...listing("RENTAL"), creationKey: crypto.randomUUID() };
    const [first, repeat] = await Promise.all([
      service.create(owner, input),
      service.create(owner, input),
    ]);
    assert.equal(first.id, repeat.id);
    const corrected = await service.create(owner, { ...input, title: "Corrected title" });
    assert.deepEqual([corrected.id, corrected.title], [first.id, "Corrected title"]);
    assert.equal((await service.mine(owner)).listings.length, 1);
  }));
