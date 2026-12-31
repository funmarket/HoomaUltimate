import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";

const db = getDatabaseClient();
const repository = new PrismaPlaceRepository(db, {} as never);
const pitchRepository = new PrismaPitchRepository(
  db,
  new PrismaAuditWriter(db),
);

test("original Pitch publishers can edit only before another active owner and Places media survives", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const publisher = await db.user.create({ data: {} });
  const unrelated = await db.user.create({ data: {} });
  const verifiedOwner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const places = [] as Array<{
    id: string;
    submissionOrigin: "OWNER" | "FANHUB";
  }>;

  for (const submissionOrigin of ["OWNER", "FANHUB"] as const) {
    const place = await db.place.create({
      data: {
        slug: `pitch-edit-${submissionOrigin.toLowerCase()}-${suffix}`,
        name: `Pitch Edit ${submissionOrigin} ${suffix}`,
        address: "25 Publisher Road",
        city: "Tunis",
        countryCode: "TN",
        timezone: "Africa/Tunis",
        submissionOrigin,
        suggestedByUserId: publisher.id,
        moderationStatus: "APPROVED",
        capabilities: {
          create: {
            kind: "PITCH",
            status: "APPROVED",
            summary: "Publisher edit fixture",
            hourlyRateMinor: 6000,
            currency: "TND",
            reviewedByUserId: admin.id,
          },
        },
      },
    });
    places.push({ id: place.id, submissionOrigin });
  }
  const fanhub = places.find((place) => place.submissionOrigin === "FANHUB")!;
  const image = await db.placeImage.create({
    data: {
      placeId: fanhub.id,
      imageUrl: "https://media.example.test/pitch-cover.webp",
      sortOrder: 0,
    },
  });

  const menu = await db.placeMenuItem.create({
    data: {
      placeId: fanhub.id,
      name: "Tea",
      price: 2.5,
      currency: "TND",
      sortOrder: 0,
    },
  });
  const placeService = new PlaceService(
    repository,
    {
      isPlatformAdmin: async (userId) => userId === admin.id,
      async requirePlatformAdmin() {},
      can: async () => false,
      async requireCapability() {},
    },
    { resolve: async (value) => value },
  );
  const readMenu = () =>
    db.placeMenuItem.findMany({ where: { placeId: fanhub.id } });

  try {
    const unsupported = {
      description: "An edit must not be applied",
      menuItems: [],
    };
    for (const userId of [publisher.id, admin.id]) {
      await assert.rejects(
        placeService.updatePitchListing(userId, fanhub.id, unsupported),
        {
          name: "ZodError",
        },
      );
    }
    assert.deepEqual(await readMenu(), [menu]);

    for (const place of places) {
      assert.equal(
        await repository.canEditPitchListing(place.id, publisher.id),
        true,
      );
      assert.equal(
        await repository.canEditPitchListing(place.id, unrelated.id),
        false,
      );
      const location = {
        address: `25 Confirmed Pitch Road ${place.submissionOrigin}`,
        latitude: 36.8123456,
        longitude: 10.1787654,
      };
      const updated = await placeService.updatePitchListing(
        publisher.id,
        place.id,
        {
          ...location,
          description: `Edited by publisher ${place.submissionOrigin}`,
        },
      );
      assert.equal(
        updated?.description,
        `Edited by publisher ${place.submissionOrigin}`,
      );
      assert.equal(updated?.moderationStatus, "APPROVED");
      const reopened = await placeService.getPublic(place.id);
      assert.deepEqual(
        {
          address: reopened.address,
          latitude: reopened.latitude,
          longitude: reopened.longitude,
        },
        location,
      );
      assert.equal(updated?.submissionOrigin, place.submissionOrigin);
      const summaryResult = await pitchRepository.updateListingSummary(
        publisher.id,
        place.id,
        { summary: `Pitch summary edited by ${place.submissionOrigin}` },
        "LISTING_EDITOR",
      );
      assert.equal(summaryResult.kind, "UPDATED");
      assert.equal(
        summaryResult.kind === "UPDATED" ? summaryResult.summary : null,
        `Pitch summary edited by ${place.submissionOrigin}`,
      );
    }

    // The legacy verified-owner-only entry point never inherits the publisher right.
    assert.equal(
      (
        await pitchRepository.updateListingSummary(
          publisher.id,
          fanhub.id,
          { summary: "Publisher on the owner-only authority" },
          "VERIFIED_OWNER",
        )
      ).kind,
      "EDITOR_REQUIRED",
    );
    await db.placeOwnership.create({
      data: {
        placeId: fanhub.id,
        userId: verifiedOwner.id,
        verifiedByUserId: admin.id,
      },
    });
    assert.equal(
      await repository.canEditPitchListing(fanhub.id, publisher.id),
      false,
    );
    assert.equal(
      await repository.canEditPitchListing(fanhub.id, verifiedOwner.id),
      true,
    );
    assert.equal(
      (
        await pitchRepository.updateListingSummary(
          publisher.id,
          fanhub.id,
          {
            summary: "Publisher overwrite blocked",
          },
          "LISTING_EDITOR",
        )
      ).kind,
      "EDITOR_REQUIRED",
    );
    assert.equal(
      (
        await pitchRepository.updateListingSummary(
          unrelated.id,
          fanhub.id,
          {
            summary: "Outsider blocked",
          },
          "LISTING_EDITOR",
        )
      ).kind,
      "EDITOR_REQUIRED",
    );
    const ownerSummary = await pitchRepository.updateListingSummary(
      verifiedOwner.id,
      fanhub.id,
      {
        summary: "Verified owner controls the listing.",
      },
      "LISTING_EDITOR",
    );
    assert.equal(ownerSummary.kind, "UPDATED");
    assert.equal(
      ownerSummary.kind === "UPDATED" && ownerSummary.summary,
      "Verified owner controls the listing.",
    );
    const capability = await db.placeCapability.findFirstOrThrow({
      where: { placeId: fanhub.id, kind: "PITCH", status: "APPROVED" },
      select: { summary: true, hourlyRateMinor: true, currency: true },
    });
    assert.deepEqual(capability, {
      summary: "Verified owner controls the listing.",
      hourlyRateMinor: 6000,
      currency: "TND",
    });
    assert.equal(
      await repository.updatePitchListing(fanhub.id, publisher.id, {
        name: "Unauthorized",
      }),
      null,
    );
    const ownerUpdate = await placeService.updatePitchListing(
      verifiedOwner.id,
      fanhub.id,
      {
        description: "Verified owner update",
      },
    );
    assert.equal(ownerUpdate?.description, "Verified owner update");
    const adminUpdate = await placeService.updatePitchListing(
      admin.id,
      fanhub.id,
      {
        description: "Platform Admin update",
      },
    );
    assert.equal(adminUpdate?.description, "Platform Admin update");
    assert.deepEqual(await readMenu(), [menu]);
    assert.deepEqual(
      await db.placeImage.findMany({
        where: { placeId: fanhub.id },
        select: { id: true },
      }),
      [{ id: image.id }],
    );
    const preserved = await db.place.findUniqueOrThrow({
      where: { id: fanhub.id },
      select: {
        submissionOrigin: true,
        suggestedByUserId: true,
        moderationStatus: true,
      },
    });
    assert.deepEqual(preserved, {
      submissionOrigin: "FANHUB",
      suggestedByUserId: publisher.id,
      moderationStatus: "APPROVED",
    });

    await placeService.update(verifiedOwner.id, fanhub.id, {
      menuItems: [{ name: "Water", price: 1.5, currency: "TND" }],
    });
    const updatedMenu = await readMenu();
    assert.deepEqual(
      updatedMenu.map(({ name, price, currency }) => ({
        name,
        price: price.toNumber(),
        currency,
      })),
      [{ name: "Water", price: 1.5, currency: "TND" }],
    );
  } finally {
    await db.auditLog.deleteMany({
      where: {
        actorUserId: {
          in: [publisher.id, unrelated.id, verifiedOwner.id, admin.id],
        },
        action: "PITCH_LISTING_SUMMARY_UPDATED",
      },
    });
    await db.place.deleteMany({
      where: { id: { in: places.map((place) => place.id) } },
    });
    await db.user.deleteMany({
      where: {
        id: { in: [publisher.id, unrelated.id, verifiedOwner.id, admin.id] },
      },
    });
  }
});
