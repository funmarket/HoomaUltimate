import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaDonationRepository } from "../apps/api/src/modules/donations/infrastructure/prisma-donation.repository.js";

const db = getDatabaseClient();

test("Donation claim acceptance serializes stock reservation and caps ordered photos at four", async () => {
  const repository = new PrismaDonationRepository(db);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  const [donor, first, second] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const subcategoryId = `donation-${suffix}`;
  const needId = `donation-need-${suffix}`;
  let offerId: string | null = null;
  try {
    await db.helpTaxonomySubcategory.create({
      data: {
        id: subcategoryId,
        requestType: "SPORT",
        sport: "OTHER",
        slug: `donation-${suffix}`,
        label: "Physical items",
        sortOrder: 900,
      },
    });
    await db.helpTaxonomyNeed.create({
      data: {
        id: needId,
        subcategoryId,
        slug: `product-${suffix}`,
        label: "Physical item",
        kind: "PRODUCT",
        sortOrder: 900,
        surfaces: { create: [{ surface: "DONATIONS" }] },
      },
    });
    const offer = await repository.create(donor.id, {
      publisher: {},
      audience: { scope: "PUBLIC" },
      donationType: "SPORT",
      sport: "OTHER",
      subcategoryId,
      needId,
      title: "One item",
      description: "One free physical item for a neighbor.",
      quantityOffered: 1,
      condition: "GOOD",
      fullAddress: "Private pickup address",
    });
    offerId = offer.id;
    const [one, two] = await Promise.all([
      repository.createClaim({
        donationOfferId: offer.id,
        claimantUserId: first.id,
        quantity: 1,
        message: "I can collect it.",
        now: new Date(),
      }),
      repository.createClaim({
        donationOfferId: offer.id,
        claimantUserId: second.id,
        quantity: 1,
        message: "I would like this item.",
        now: new Date(),
      }),
    ]);
    assert.equal(one.kind, "UPDATED");
    assert.equal(two.kind, "UPDATED");
    const claimRows = await repository.listClaims(offer.id);
    const accepted = await Promise.all(
      claimRows.map((row) => repository.acceptClaim(offer.id, row.id, new Date())),
    );
    assert.equal(accepted.filter((result) => result.kind === "UPDATED").length, 1);
    assert.equal(accepted.filter((result) => result.kind === "INSUFFICIENT_STOCK").length, 1);

    for (let index = 0; index < 4; index++)
      await repository.addExternal(offer.id, `https://images.example.test/${index}.webp`);
    await assert.rejects(
      () => repository.addExternal(offer.id, "https://images.example.test/fifth.webp"),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "DONATION_IMAGE_LIMIT_REACHED",
    );
    const images = await repository.list(offer.id);
    assert.deepEqual(
      images.map((image) => image.sortOrder),
      [0, 1, 2, 3],
    );
    await repository.reorder(offer.id, [
      images[3]!.id,
      images[2]!.id,
      images[1]!.id,
      images[0]!.id,
    ]);
    assert.deepEqual(
      (await repository.list(offer.id)).map((image) => image.id),
      [images[3]!.id, images[2]!.id, images[1]!.id, images[0]!.id],
    );
    assert.equal((await repository.getById(offer.id))?.fullAddress, "Private pickup address");
  } finally {
    if (offerId) await db.donationOffer.deleteMany({ where: { id: offerId } });
    await db.user.deleteMany({ where: { id: { in: [donor.id, first.id, second.id] } } });
    await db.helpTaxonomyNeed.deleteMany({ where: { id: needId } });
    await db.helpTaxonomySubcategory.deleteMany({ where: { id: subcategoryId } });
  }
});

test("Donation claim creation cannot succeed after cancellation commits", async () => {
  const repository = new PrismaDonationRepository(db);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  const [donor, claimant] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const subcategoryId = `donation-race-${suffix}`;
  const needId = `donation-race-need-${suffix}`;
  let offerId: string | null = null;
  try {
    await db.helpTaxonomySubcategory.create({
      data: {
        id: subcategoryId,
        requestType: "SPORT",
        sport: "OTHER",
        slug: `donation-race-${suffix}`,
        label: "Physical items",
        sortOrder: 901,
      },
    });
    await db.helpTaxonomyNeed.create({
      data: {
        id: needId,
        subcategoryId,
        slug: `product-race-${suffix}`,
        label: "Physical item",
        kind: "PRODUCT",
        sortOrder: 901,
        surfaces: { create: [{ surface: "DONATIONS" }] },
      },
    });
    const offer = await repository.create(donor.id, {
      publisher: {},
      audience: { scope: "PUBLIC" },
      donationType: "SPORT",
      sport: "OTHER",
      subcategoryId,
      needId,
      title: "One item",
      description: "One free physical item for a neighbor.",
      quantityOffered: 1,
      condition: "GOOD",
      fullAddress: "Private pickup address",
    });
    offerId = offer.id;

    let pendingClaim!: ReturnType<PrismaDonationRepository["createClaim"]>;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offer.id} FOR UPDATE`;
      pendingClaim = repository.createClaim({
        donationOfferId: offer.id,
        claimantUserId: claimant.id,
        quantity: 1,
        message: "I can collect it.",
        now: new Date(),
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      await tx.donationOffer.update({
        where: { id: offer.id },
        data: { status: "CANCELLED" },
      });
    });

    assert.equal((await pendingClaim).kind, "OFFER_NOT_CLAIMABLE");
    assert.equal(await db.donationClaim.count({ where: { donationOfferId: offer.id } }), 0);
  } finally {
    if (offerId) await db.donationOffer.deleteMany({ where: { id: offerId } });
    await db.user.deleteMany({ where: { id: { in: [donor.id, claimant.id] } } });
    await db.helpTaxonomyNeed.deleteMany({ where: { id: needId } });
    await db.helpTaxonomySubcategory.deleteMany({ where: { id: subcategoryId } });
  }
});
