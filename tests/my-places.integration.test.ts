import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { pitchPlaceReservationGuard } from "../apps/api/src/modules/pitch/infrastructure/pitch-place-reservation-guard.persistence.js";

const db = getDatabaseClient();

test("My Places uses actual submission and verified ownership, not visibility or badge precedence", async () => {
  const fan = await db.user.create({ data: {} });
  const owner = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const ids: string[] = [];
  const repo = new PrismaPlaceRepository(db, new PrismaAuditWriter(db), pitchPlaceReservationGuard);
  const suffix = fan.id;
  try {
    const pitch = await db.place.create({
      data: {
        slug: `my-places-fan-${suffix}`,
        name: "Fan Pitch",
        address: "Fan Road",
        suggestedByUserId: fan.id,
        moderationStatus: "APPROVED",
        submissionOrigin: "FANHUB",
        capabilities: { create: { kind: "PITCH", status: "APPROVED" } },
      },
    });
    ids.push(pitch.id);
    let fanPage = await repo.listMine(fan.id);
    assert.equal(fanPage.items.length, 1);
    assert.equal(fanPage.items[0]?.canEditPitchListing, true);
    assert.equal(fanPage.items[0]?.verifiedOwner, false);

    await db.placeOwnership.create({
      data: { placeId: pitch.id, userId: owner.id, verifiedByUserId: outsider.id },
    });
    fanPage = await repo.listMine(fan.id);
    assert.equal(fanPage.items[0]?.submittedByMe, true);
    assert.equal(fanPage.items[0]?.canEditPitchListing, false);
    assert.equal(fanPage.items[0]?.canManagePlace, false);
    assert.equal(await repo.canEditPitchListing(pitch.id, fan.id), false);
    const ownerPage = await repo.listMine(owner.id);
    assert.equal(ownerPage.items.length, 1);
    assert.equal(ownerPage.items[0]?.verifiedOwner, true);
    assert.equal(ownerPage.items[0]?.canEditPitchListing, true);
    assert.equal(ownerPage.items[0]?.submittedByMe, false);

    const spot = await db.place.create({
      data: {
        slug: `my-places-owned-${suffix}`,
        name: "Owner Spot",
        address: "Owner Road",
        suggestedByUserId: owner.id,
        moderationStatus: "APPROVED",
        submissionOrigin: "OWNER",
        ownerships: { create: { userId: owner.id, verifiedByUserId: outsider.id } },
      },
    });
    ids.push(spot.id);
    const pending = await db.place.create({
      data: {
        slug: `my-places-pending-${suffix}`,
        name: "Pending",
        address: "Pending Road",
        suggestedByUserId: fan.id,
        moderationStatus: "PENDING",
        submissionOrigin: "FANHUB",
        capabilities: { create: { kind: "PITCH", status: "PENDING" } },
      },
    });
    ids.push(pending.id);
    const privateSpot = await db.place.create({
      data: {
        slug: `my-places-private-${suffix}`,
        name: "Other",
        address: "Other Road",
        suggestedByUserId: outsider.id,
        moderationStatus: "PENDING",
      },
    });
    ids.push(privateSpot.id);

    assert.equal((await repo.listMine(owner.id)).items.length, 2);
    assert.equal(
      (await repo.listMine(owner.id)).items.filter((item) => item.id === spot.id).length,
      1,
    );
    const fanItems = (await repo.listMine(fan.id)).items;
    assert.equal(fanItems.length, 2);
    assert.equal(fanItems.find((item) => item.id === pending.id)?.canManagePlace, true);
    assert.equal(fanItems.find((item) => item.id === pending.id)?.pitchStatus, "PENDING");
    assert.equal(
      fanItems.some((item) => item.id === privateSpot.id),
      false,
    );
    assert.deepEqual(
      (await repo.listMine(outsider.id)).items.map((item) => item.id),
      [privateSpot.id],
    );
    // Cursor advances the same private query, including after an excluded row.
    assert.deepEqual(
      (await repo.listMine(fan.id, fanItems[0]!.id)).items.map((item) => item.id),
      [fanItems[1]!.id],
    );
    await db.place.update({ where: { id: pending.id }, data: { archivedAt: new Date() } });
    assert.deepEqual(
      (await repo.listMine(fan.id)).items.map((item) => item.id),
      [pitch.id],
    );
    await db.placeOwnership.update({
      where: { placeId_userId: { placeId: pitch.id, userId: owner.id } },
      data: { revokedAt: new Date() },
    });
    assert.equal(
      (await repo.listMine(owner.id)).items.some((item) => item.id === pitch.id),
      false,
    );
    assert.equal((await repo.listMine(fan.id)).items[0]?.canEditPitchListing, true);
  } finally {
    await db.place.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: [fan.id, owner.id, outsider.id] } } });
  }
});
