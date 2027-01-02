import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { venuePlaceSuggestionSchema } from "@hooma/contracts/places";
import { suggestCanonicalPlace } from "../apps/api/src/modules/places/boundary/canonical-place.persistence.js";
import { writeVenueBookingNotification as notify } from "../apps/api/src/modules/notifications/infrastructure/venue-booking-notification.writer.js";
import { PrismaVenuePlacesReader } from "../apps/api/src/modules/places/infrastructure/prisma-venue-places.reader.js";
const db = getDatabaseClient();
test("Venue registration preserves the six chosen photos, does not create Watch discovery, and gates publication until the minimum gallery exists", async () => {
  const owner = await db.user.create({ data: {} });
  const ids: string[] = [];
  try {
    const imageUrls = Array.from(
      { length: 6 },
      (_, index) => `https://example.test/gallery-${index}.webp`,
    );
    const submission = venuePlaceSuggestionSchema.parse({
      intent: "VENUES",
      name: "Gallery fixture " + crypto.randomUUID(),
      address: "Fixture street",
      submissionOrigin: "OWNER",
      phone: "+21622123456",
      imageUrls,
    });
    const result = await db.$transaction((tx) =>
      suggestCanonicalPlace(tx, owner.id, submission, "OWNER", null),
    );
    assert.equal(result.outcome, "CREATED");
    ids.push(result.place.id);
    assert.equal(result.place.images.length, 6);
    assert.equal(await db.placeDiscovery.count({ where: { placeId: result.place.id } }), 0);
    const row = await db.place.findUniqueOrThrow({ where: { id: result.place.id } });
    assert.equal(row.venueRegistration, true);
    const reader = new PrismaVenuePlacesReader();
    assert.equal(
      await db.$transaction((tx) => reader.publicationGalleryReady(tx, result.place.id)),
      true,
    );
    await db.placeImage.deleteMany({ where: { placeId: result.place.id, sortOrder: { gte: 2 } } });
    assert.equal(
      await db.$transaction((tx) => reader.publicationGalleryReady(tx, result.place.id)),
      false,
    );
  } finally {
    for (const id of ids) {
      await db.placeImage.deleteMany({ where: { placeId: id } });
      await db.placeOwnershipClaim.deleteMany({ where: { placeId: id } });
      await db.place.delete({ where: { id } });
    }
    await db.user.delete({ where: { id: owner.id } });
  }
});

test("new Place listing remains a private editable draft until approval and verified ownership", async () => {
  const [owner, other] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const reader = new PrismaVenuePlacesReader();
  const { createVenueListing, editVenueListing, listPlaceResources } =
    await import("../apps/api/src/modules/venues/infrastructure/venue-management.persistence.js");
  const { getVenueListing } =
    await import("../apps/api/src/modules/venues/infrastructure/venue-listings.persistence.js");
  const { venueListingInputSchema } = await import("@hooma/contracts/venues");
  const place = await db.place.create({
    data: {
      slug: "venue-draft-" + crypto.randomUUID(),
      name: "Draft court",
      address: "Fixture street",
      city: "Tunis",
      countryCode: "TN",
      timezone: null,
      phone: "+21622123456",
      suggestedByUserId: owner.id,
      submissionOrigin: "OWNER",
      venueRegistration: true,
      moderationStatus: "PENDING",
      images: {
        create: [0, 1, 2].map((sortOrder) => ({
          imageUrl: "https://example.test/fixture-" + sortOrder + ".webp",
          sortOrder,
        })),
      },
    },
  });
  const resourceId = crypto.randomUUID();
  const draft = venueListingInputSchema.parse({
    kind: "RENTAL",
    placeId: place.id,
    title: "Draft padel",
    description: "Fixture",
    activityId: "rental-padel",
    attributes: { "singles-or-doubles": "Both" },
    resources: [{ id: resourceId, name: "Court", capacity: 4, exclusive: true }],
    options: [
      {
        id: crypto.randomUUID(),
        resourceId,
        name: "60 minutes",
        unit: "SESSION",
        catalogueUnit: "SLOT_60M",
        durationMinutes: 60,
        maxUnits: 1,
        minQuantity: 1,
        maxQuantity: 4,
        priceMinor: 5000,
        rateBasis: "BOOKING",
      },
    ],
    schedules: [{ resourceId, weekday: 0, startMinute: 540, endMinute: 1020 }],
    currency: "TND",
    paymentMethods: ["CASH"],
    published: false,
  });
  try {
    await assert.rejects(
      db.$transaction((tx) => createVenueListing(tx, reader, notify, other.id, draft, new Date())),
    );
    await assert.rejects(
      db.$transaction((tx) =>
        createVenueListing(tx, reader, notify, owner.id, { ...draft, published: true }, new Date()),
      ),
    );
    // A stranger or an attempted public listing cannot repair the pending Place.
    assert.equal((await db.place.findUniqueOrThrow({ where: { id: place.id } })).timezone, null);
    const listing = await db.$transaction((tx) =>
      createVenueListing(tx, reader, notify, owner.id, draft, new Date()),
    );
    assert.equal(
      (await db.place.findUniqueOrThrow({ where: { id: place.id } })).timezone,
      "Africa/Tunis",
    );
    assert.equal(await db.placeImage.count({ where: { placeId: place.id } }), 3);
    assert.equal(listing.place?.id, place.id);
    assert.equal(listing.published, false);
    await assert.rejects(db.$transaction((tx) => getVenueListing(tx, reader, listing.id)));
    await assert.rejects(
      db.$transaction((tx) => getVenueListing(tx, reader, listing.id, other.id)),
    );
    const managed = await db.$transaction((tx) =>
      getVenueListing(tx, reader, listing.id, owner.id),
    );
    assert.equal(managed.place?.name, "Draft court");
    const edited = await db.$transaction((tx) =>
      editVenueListing(tx, reader, notify, owner.id, listing.id, listing.revision, {
        ...draft,
        title: "Updated draft padel",
      }),
    );
    await assert.rejects(
      db.$transaction((tx) =>
        editVenueListing(tx, reader, notify, owner.id, listing.id, edited.revision, {
          ...draft,
          published: true,
        }),
      ),
    );
    await db.place.update({ where: { id: place.id }, data: { moderationStatus: "APPROVED" } });
    // Nobody can offer a class here until the Place has a verified owner to approve it.
    await assert.rejects(
      db.$transaction((tx) => listPlaceResources(tx, reader, other.id, place.id, "CLASS")),
    );
    await assert.rejects(
      db.$transaction((tx) =>
        editVenueListing(tx, reader, notify, owner.id, listing.id, edited.revision, {
          ...draft,
          published: true,
        }),
      ),
    );
    await db.placeOwnership.create({
      data: { placeId: place.id, userId: owner.id, verifiedByUserId: other.id },
    });
    const published = await db.$transaction((tx) =>
      editVenueListing(tx, reader, notify, owner.id, listing.id, edited.revision, {
        ...draft,
        published: true,
      }),
    );
    assert.equal(
      (await db.$transaction((tx) => getVenueListing(tx, reader, listing.id))).id,
      published.id,
    );
    assert.deepEqual(
      (await db.$transaction((tx) => listPlaceResources(tx, reader, other.id, place.id, "CLASS")))
        .resources,
      draft.resources,
    );
  } finally {
    await db.venueListing.deleteMany({ where: { placeId: place.id } });
    await db.placeImage.deleteMany({ where: { placeId: place.id } });
    await db.placeOwnership.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
  }
});
