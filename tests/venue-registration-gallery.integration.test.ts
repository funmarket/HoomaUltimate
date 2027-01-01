import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { venuePlaceSuggestionSchema } from "@hooma/contracts/places";
import { suggestCanonicalPlace } from "../apps/api/src/modules/places/boundary/canonical-place.persistence.js";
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
