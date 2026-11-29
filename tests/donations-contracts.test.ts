import assert from "node:assert/strict";
import test from "node:test";
import {
  donationClaimCreateSchema,
  donationClaimStatusSchema,
  donationImageReorderSchema,
  donationOfferCreateSchema,
  donationOfferStatusSchema,
  donationItemConditionSchema,
  donationOfferSchema,
} from "@hooma/contracts/donations";

const validOffer = {
  publisher: {},
  audience: { scope: "PUBLIC" as const },
  donationType: "SPORT" as const,
  sport: "RUNNING" as const,
  subcategoryId: "running-shoes",
  needId: "running-shoes-free",
  title: "Running shoes to give away",
  description: "Clean running shoes, available for a local runner.",
  quantityOffered: 2,
  sizeLabel: "EU 43",
  condition: "GOOD" as const,
  city: "Tunis",
  houma: "La Marsa",
  fullAddress: "12 Example Street, Tunis",
  locationNote: "Pickup near the main entrance.",
  expiresAt: "2026-12-20T12:00:00.000Z",
};

test("Donations accepts the approved physical PRODUCT offer shape", () => {
  const parsed = donationOfferCreateSchema.parse(validOffer);
  assert.equal(parsed.quantityOffered, 2);
  assert.equal(parsed.condition, "GOOD");
  assert.equal(parsed.donationType, "SPORT");
});

test("Donations rejects invalid quantity, conflicting publisher, and incomplete audience", () => {
  assert.throws(() => donationOfferCreateSchema.parse({ ...validOffer, quantityOffered: 0 }));
  assert.throws(() =>
    donationOfferCreateSchema.parse({
      ...validOffer,
      publisher: { publisherCommunityId: "community-1", publisherTeamId: "team-1" },
    }),
  );
  assert.throws(() =>
    donationOfferCreateSchema.parse({ ...validOffer, audience: { scope: "HOOMA_COMMUNITY" } }),
  );
});

test("Community Donations require Community taxonomy and cannot carry a Sport", () => {
  assert.throws(() =>
    donationOfferCreateSchema.parse({
      ...validOffer,
      donationType: "COMMUNITY",
      sport: "RUNNING",
    }),
  );
  assert.throws(() =>
    donationOfferCreateSchema.parse({
      ...validOffer,
      donationType: "COMMUNITY",
      sport: null,
      subcategoryId: null,
      needId: null,
    }),
  );
});

test("Donations claim quantities and private coordination messages are bounded", () => {
  assert.deepEqual(
    donationClaimCreateSchema.parse({ quantity: 1, message: "I can collect this tomorrow." }),
    { quantity: 1, message: "I can collect this tomorrow." },
  );
  assert.throws(() => donationClaimCreateSchema.parse({ quantity: 0, message: "Hello" }));
  assert.throws(() => donationClaimCreateSchema.parse({ quantity: 1, message: "   " }));
});

test("Donations exposes only its approved item conditions and lifecycle states", () => {
  for (const condition of ["NEW", "LIKE_NEW", "GOOD", "FAIR"] as const) {
    assert.equal(donationItemConditionSchema.parse(condition), condition);
  }
  assert.throws(() => donationItemConditionSchema.parse("USED_OK"));

  for (const status of ["OPEN", "FULFILLED", "CANCELLED", "EXPIRED"] as const) {
    assert.equal(donationOfferStatusSchema.parse(status), status);
  }
  for (const status of ["PENDING", "ACCEPTED", "DECLINED", "WITHDRAWN", "FULFILLED"] as const) {
    assert.equal(donationClaimStatusSchema.parse(status), status);
  }
});

test("Donation image ordering is unique and bounded to four items", () => {
  assert.deepEqual(donationImageReorderSchema.parse({ imageIds: ["a", "b", "c", "d"] }), {
    imageIds: ["a", "b", "c", "d"],
  });
  assert.throws(() => donationImageReorderSchema.parse({ imageIds: ["a", "a"] }));
  assert.throws(() => donationImageReorderSchema.parse({ imageIds: ["a", "b", "c", "d", "e"] }));
});

test("public Donation serialization schema has no exact pickup address field", () => {
  const offer = donationOfferSchema.parse({
    id: "offer-1",
    createdByUserId: "user-1",
    publisherCommunityId: null,
    publisherTeamId: null,
    publisherAthletesCommunityId: null,
    audienceScope: "PUBLIC",
    audienceCommunityId: null,
    audienceAthletesCommunityId: null,
    donationType: "SPORT",
    sport: "RUNNING",
    subcategoryId: "running-shoes",
    needId: "running-shoes-free",
    title: "Running shoes to give away",
    description: "Clean running shoes, available for a local runner.",
    quantityOffered: 2,
    availableQuantity: 1,
    sizeLabel: "EU 43",
    condition: "GOOD",
    placeId: null,
    city: "Tunis",
    houma: "La Marsa",
    locationNote: "Pickup near the main entrance.",
    taxonomy: null,
    donor: null,
    images: [],
    status: "OPEN",
    expiresAt: null,
    createdAt: "2026-11-29T12:00:00.000Z",
    updatedAt: "2026-11-29T12:00:00.000Z",
    fullAddress: "12 Example Street, Tunis",
  });
  assert.equal("fullAddress" in offer, false);
});
