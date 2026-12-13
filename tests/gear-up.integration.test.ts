import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { suggestCanonicalPlace } from "../apps/api/src/modules/places/boundary/canonical-place.persistence.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const repositoryUrl = new URL(
  "../apps/api/src/modules/gear-up/infrastructure/prisma-gear-up.repository.ts",
  import.meta.url,
);

const db = getDatabaseClient();

async function loadRepository() {
  assert.equal(existsSync(repositoryUrl), true, "Gear Up Prisma repository must exist");
  return import(repositoryUrl.href);
}

function input(name: string, address: string) {
  return {
    place: {
      name,
      address,
      city: "Tunis",
      houma: "Centre",
      latitude: 36.8023456,
      longitude: 10.1723456,
      phone: null,
      websiteUrl: null,
      imageUrl: null,
      imageUrls: [],
      description: "Local sports shop",
      category: null,
      email: null,
      menuItems: [],
      submissionOrigin: "FANHUB",
    },
    shop: {
      offerTypes: ["SPORTSWEAR", "GEAR"],
      sports: ["FOOTBALL"],
      categories: ["JERSEYS_KITS", "BALLS"],
      paymentMethods: [],
    },
  };
}

test("Gear Up repository reuses canonical Place and approves Place plus shop atomically", async () => {
  const { PrismaGearUpRepository } = await loadRepository();
  const repository = new PrismaGearUpRepository(db, new PrismaAuditWriter(db));
  const suffix = Date.now().toString(36);
  const submitter = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });

  try {
    const first = await repository.suggest(
      submitter.id,
      input(`Gear Up Store ${suffix}`, `10 Gear Street ${suffix}`),
    );
    assert.equal(first.outcome, "CREATED");
    assert.equal(first.status, "PENDING");
    assert.equal(first.shopModerationStatus, "PENDING");

    const placeId = first.place.id;
    // The applicant sees their own submission and its state; another member sees none of it.
    assert.deepEqual(
      (await repository.listSubmitted(submitter.id)).map((item) => [
        item.place.id,
        item.moderationStatus,
      ]),
      [[placeId, "PENDING"]],
    );
    assert.equal((await repository.listSubmitted(admin.id)).length, 0);
    assert.equal(await db.placeDiscovery.count({ where: { placeId, kind: "GEAR_UP" } }), 1);
    assert.equal(await db.gearUpShop.count({ where: { placeId } }), 1);
    const genericPlaces = new PrismaPlaceRepository(db, new PrismaAuditWriter(db));
    assert.equal(
      (await genericPlaces.pendingPlaces()).some((item) => item.place.id === placeId),
      false,
      "Initial Gear Up submissions must not also enter the generic Place review queue",
    );

    const duplicate = await repository.suggest(
      submitter.id,
      input(`Gear Up Store ${suffix}`, `10 Gear Street ${suffix}`),
    );
    assert.equal(duplicate.outcome, "EXISTING");
    assert.equal(duplicate.place.id, placeId);
    assert.equal(
      await db.place.count({
        where: { name: `Gear Up Store ${suffix}`, address: `10 Gear Street ${suffix}` },
      }),
      1,
    );
    assert.equal(await db.gearUpShop.count({ where: { placeId } }), 1);

    assert.equal(
      (await repository.listPublic({})).some((item) => item.place.id === placeId),
      false,
    );

    assert.equal(
      await repository.review(admin.id, placeId, {
        decision: "APPROVE",
        note: "Gear Up listing approved",
      }),
      true,
    );

    assert.equal((await repository.listSubmitted(submitter.id))[0]?.moderationStatus, "APPROVED");

    const approvedPlace = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { moderationStatus: true },
    });
    const approvedShop = await db.gearUpShop.findUniqueOrThrow({
      where: { placeId },
      select: { moderationStatus: true },
    });
    assert.equal(approvedPlace.moderationStatus, "APPROVED");
    assert.equal(approvedShop.moderationStatus, "APPROVED");
    assert.equal(
      (await repository.listPublic({ offer: "GEAR" })).some((item) => item.place.id === placeId),
      true,
    );

    const locations = await repository.locationOptions({});
    assert.ok(locations.cities.includes("Tunis"), "Approved shop city is offered as a filter");
    const tunisAreas = await repository.locationOptions({ city: "tunis" });
    assert.ok(tunisAreas.houmas.includes("Centre"), "Houmas narrow case-insensitively by city");
    assert.equal(typeof locations.truncated, "boolean");
    const publicShop = (await repository.listPublic({})).find((item) => item.place.id === placeId);
    assert.equal(
      Object.keys(publicShop ?? {}).some((key) => /submit|review|applicant/i.test(key)),
      false,
      "Public reads carry no applicant or review data",
    );

    const reopened = await repository.getPublic(placeId);
    assert.deepEqual(
      [reopened?.place.address, reopened?.place.latitude, reopened?.place.longitude],
      [`10 Gear Street ${suffix}`, 36.8023456, 10.1723456],
    );

    const updated = await repository.updateShop(placeId, {
      paymentMethods: ["CASH", "CRYPTO"],
    });
    assert.deepEqual(updated?.paymentMethods, ["CASH", "CRYPTO"]);
    assert.deepEqual((await repository.getPublic(placeId))?.paymentMethods, ["CASH", "CRYPTO"]);
  } finally {
    await db.place.deleteMany({ where: { suggestedByUserId: submitter.id } });
    await db.user.deleteMany({ where: { id: { in: [submitter.id, admin.id] } } });
  }
});

test("Gear Up review preserves approved Place while approving pending shop", async () => {
  const { PrismaGearUpRepository } = await loadRepository();
  const repository = new PrismaGearUpRepository(db, new PrismaAuditWriter(db));
  const suffix = Date.now().toString(36);
  const submitter = await db.user.create({ data: {} });
  const placeAdmin = await db.user.create({ data: {} });
  const gearUpAdmin = await db.user.create({ data: {} });

  try {
    const created = await repository.suggest(
      submitter.id,
      input(`Gear Up Approved Place ${suffix}`, `20 Gear Street ${suffix}`),
    );
    assert.equal(created.outcome, "CREATED");
    assert.equal(created.status, "PENDING");

    const placeId = created.place.id;
    const places = new PrismaPlaceRepository(db, new PrismaAuditWriter(db));
    assert.equal(
      await places.reviewPlace(placeAdmin.id, placeId, {
        decision: "APPROVE",
        note: "Canonical Place approved first",
      }),
      true,
    );

    const beforeShopReview = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { moderationStatus: true, reviewedByUserId: true, reviewNote: true },
    });
    assert.equal(beforeShopReview.moderationStatus, "APPROVED");
    assert.equal(beforeShopReview.reviewedByUserId, placeAdmin.id);
    assert.equal(beforeShopReview.reviewNote, "Canonical Place approved first");

    assert.equal(
      await repository.review(gearUpAdmin.id, placeId, {
        decision: "APPROVE",
        note: "Gear Up shop approved",
      }),
      true,
    );

    const afterPlace = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { moderationStatus: true, reviewedByUserId: true, reviewNote: true },
    });
    const reviewedShop = await db.gearUpShop.findUniqueOrThrow({
      where: { placeId },
      select: { moderationStatus: true, reviewedByUserId: true, reviewNote: true },
    });

    assert.equal(afterPlace.moderationStatus, "APPROVED");
    assert.equal(afterPlace.reviewedByUserId, placeAdmin.id);
    assert.equal(afterPlace.reviewNote, "Canonical Place approved first");
    assert.equal(reviewedShop.moderationStatus, "APPROVED");
    assert.equal(reviewedShop.reviewedByUserId, gearUpAdmin.id);
    assert.equal(reviewedShop.reviewNote, "Gear Up shop approved");
  } finally {
    await db.place.deleteMany({ where: { suggestedByUserId: submitter.id } });
    await db.user.deleteMany({
      where: { id: { in: [submitter.id, placeAdmin.id, gearUpAdmin.id] } },
    });
  }
});

test("Gear Up records the real applicant, not the original Place submitter", async () => {
  const { PrismaGearUpRepository } = await loadRepository();
  const repository = new PrismaGearUpRepository(db, new PrismaAuditWriter(db));
  const suffix = Date.now().toString(36);
  const presentation = (name: string) => ({
    create: { username: `${name}${suffix}`, displayName: `Person ${name}` },
  });
  const original = await db.user.create({ data: { presentation: presentation("orig") } });
  const applicant = await db.user.create({ data: { presentation: presentation("appl") } });
  const admin = await db.user.create({ data: {} });
  const data = input(`Shared Place ${suffix}`, `20 Shared Street ${suffix}`);

  try {
    // Account A first submits the canonical Place elsewhere; account B then registers it for Gear Up.
    const place = await db.$transaction((tx) =>
      suggestCanonicalPlace(tx, original.id, data.place, "FANHUB", null),
    );
    const registered = await repository.suggest(applicant.id, data);
    assert.equal(registered.outcome, "EXISTING");
    assert.equal(registered.place.id, place.place.id);
    const placeId = place.place.id;

    assert.deepEqual(
      (await repository.listSubmitted(applicant.id)).map((item) => item.place.id),
      [placeId],
    );
    assert.equal((await repository.listSubmitted(original.id)).length, 0);

    // A later duplicate registration by the original submitter must not take over the applicant.
    await repository.suggest(original.id, data);
    assert.equal(
      (await db.gearUpShop.findUniqueOrThrow({ where: { placeId } })).submittedByUserId,
      applicant.id,
    );
    assert.equal((await repository.listSubmitted(original.id)).length, 0);

    const queued = (await repository.pending()).find((item) => item.placeId === placeId);
    assert.equal(queued?.applicant?.userId, applicant.id);
    assert.equal(queued?.placeSubmitter.userId, original.id);

    // A shop registered before the applicant was recorded stays moderatable with an unknown applicant.
    await db.gearUpShop.update({ where: { placeId }, data: { submittedByUserId: null } });
    const legacy = (await repository.pending()).find((item) => item.placeId === placeId);
    assert.equal(legacy?.applicant, null);
    assert.equal(legacy?.placeSubmitter.userId, original.id);
    assert.equal((await repository.listSubmitted(original.id)).length, 0);
    assert.equal(
      await repository.review(admin.id, placeId, { decision: "APPROVE", note: "ok" }),
      true,
    );
  } finally {
    await db.place.deleteMany({ where: { suggestedByUserId: original.id } });
    await db.user.deleteMany({ where: { id: { in: [original.id, applicant.id, admin.id] } } });
  }
});
