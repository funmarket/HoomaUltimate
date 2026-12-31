import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { pitchApplicationSchema } from "@hooma/contracts/pitch";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";
import { PitchModerationService } from "../apps/api/src/modules/pitch/application/pitch-moderation.service.js";
import { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";

const db = getDatabaseClient();

const allowAdmin: PlatformAdminAccessPort = {
  async isPlatformAdmin() {
    return true;
  },
  async requirePlatformAdmin() {},
  async can() {
    return true;
  },
  async requireCapability() {},
};
// A verified owner edits the listing as an owner, never as a platform admin.
const ownerPort: PlatformAdminAccessPort = {
  ...allowAdmin,
  isPlatformAdmin: async () => false,
};

test("an approved community Pitch allows its verified owner to update it without changing provenance or review history", async () => {
  const suffix = Date.now().toString(36);
  const suggester = await db.user.create({ data: {} });
  const claimant = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  await db.userPresentation.create({
    data: {
      userId: suggester.id,
      username: `pitch_suggester_${suffix}`,
      displayName: "Pitch Suggester",
    },
  });
  const places = new PrismaPlaceRepository(db, new PrismaAuditWriter(db));
  const placeService = new PlaceService(places, allowAdmin, {
    resolve: async (value) => value,
  });
  const pitchRepository = new PrismaPitchRepository(
    db,
    new PrismaAuditWriter(db),
  );
  const pitchReader = new ApprovedPitchReader(pitchRepository);
  const pitchSuggestions = new PitchSuggestionService(pitchRepository);
  const pitchOwner = new PitchOwnerService(
    pitchRepository,
    placeService,
    ownerPort,
  );
  const pitchModeration = new PitchModerationService(
    pitchRepository,
    allowAdmin,
  );

  let placeId: string | null = null;
  let claimId: string | null = null;

  try {
    const suggested = await pitchSuggestions.suggest(suggester.id, {
      place: {
        name: `Community Pitch ${suffix}`,
        address: "18 Football Road",
        city: "Tunis",
        houma: "El Menzah",
        latitude: null,
        longitude: null,
        phone: "+21671000123",
        email: null,
        websiteUrl: null,
        imageUrl: null,
        imageUrls: [],
        description: "A real local football ground suggested by the community.",
        category: "Football pitch",
        menuItems: [],
        submissionOrigin: "FANHUB",
      },
      listingDetails: {
        environment: "OUTDOOR",
        surfaceType: "ARTIFICIAL_TURF",
        formats: ["FIVE_V_FIVE", "SEVEN_V_SEVEN"],
        facilities: ["LIGHTING", "CHANGING_ROOMS"],
      },
    });
    assert.equal(suggested.outcome, "CREATED");
    placeId = suggested.place.id;
    assert.equal(suggested.status, "PENDING");

    const pendingCapability = await db.placeCapability.findUnique({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
    });
    assert.ok(pendingCapability);
    assert.equal(pendingCapability.status, "PENDING");
    assert.equal(
      pendingCapability.hourlyRateMinor,
      null,
      "no venue-wide rate is recorded",
    );
    assert.deepEqual(pendingCapability.listingDetails, {
      environment: "OUTDOOR",
      surfaceType: "ARTIFICIAL_TURF",
      formats: ["FIVE_V_FIVE", "SEVEN_V_SEVEN"],
      facilities: ["LIGHTING", "CHANGING_ROOMS"],
    });

    const queueItem = (await pitchModeration.pending(admin.id)).find(
      (item) =>
        item.target === "INITIAL_SUGGESTION" && item.place.id === placeId,
    );
    assert.ok(queueItem);
    assert.deepEqual(
      queueItem.listingDetails,
      pendingCapability.listingDetails,
    );

    assert.deepEqual(
      await pitchModeration.review(
        admin.id,
        "INITIAL_SUGGESTION",
        pendingCapability.id,
        {
          decision: "APPROVE",
          note: "Confirmed as a real football pitch with reviewed rental pricing",
        },
      ),
      { ok: true },
    );

    assert.equal(
      await db.placeOwnership.count({
        where: { placeId, userId: suggester.id, revokedAt: null },
      }),
      0,
      "suggesting somebody else's pitch must not make the suggester its verified owner",
    );
    assert.equal(
      await places.canManage(placeId, suggester.id),
      false,
      "an approved Pitch suggestion must stop being editable by an unverified suggester",
    );

    const publicBeforeClaim = await pitchReader.getApproved(placeId);
    assert.equal(publicBeforeClaim.place.id, placeId);
    assert.deepEqual(
      publicBeforeClaim.listingDetails,
      pendingCapability.listingDetails,
    );

    const claim = await places.claimOwnership(claimant.id, placeId, {
      evidence:
        "Venue lease and management documents are available for App review.",
    });
    claimId = claim.id;
    assert.equal(claim.status, "PENDING");
    assert.equal(
      await places.reviewOwnershipClaim(admin.id, claim.id, {
        decision: "APPROVE",
      }),
      true,
    );
    assert.equal(await places.hasVerifiedOwnership(placeId, claimant.id), true);
    assert.equal(
      (
        await db.place.findUniqueOrThrow({
          where: { id: placeId },
          select: { submissionOrigin: true },
        })
      ).submissionOrigin,
      "FANHUB",
      "a later verified owner claim must not rewrite immutable Pitch submission provenance",
    );

    const beforeOwnerUpdate = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
    });
    const updated = await pitchOwner.updateListingSummary(
      claimant.id,
      placeId,
      {
        summary: "Verified owner manages the community Pitch directly.",
      },
    );
    assert.equal(
      updated.summary,
      "Verified owner manages the community Pitch directly.",
    );

    // Legacy PATCH /manage compatibility adapter (ADR-073): same single mutation, legacy gates and codes.
    const legacyBody = pitchApplicationSchema.parse({
      summary: "Legacy clients still send the retired venue rate.",
      hourlyRateMinor: 9999,
      currency: "TND",
    });
    assert.deepEqual(
      Object.keys(legacyBody),
      ["summary"],
      "retired rate keys are stripped",
    );
    const legacy = await pitchOwner.updateApprovedProfile(
      claimant.id,
      placeId,
      legacyBody,
    );
    assert.equal(legacy.summary, legacyBody.summary);
    await assert.rejects(
      () => pitchOwner.updateApprovedProfile(suggester.id, placeId, legacyBody),
      (error: unknown) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "VERIFIED_PLACE_OWNER_REQUIRED",
      "the original publisher does not inherit the listing-summary right on the legacy route",
    );
    assert.equal(
      (
        await db.placeCapability.findUniqueOrThrow({
          where: { placeId_kind: { placeId, kind: "PITCH" } },
        })
      ).hourlyRateMinor,
      beforeOwnerUpdate.hourlyRateMinor,
      "the retired venue rate is never written",
    );
    await pitchOwner.updateListingSummary(claimant.id, placeId, {
      summary: "Verified owner manages the community Pitch directly.",
    });

    const finalPublicProfile = await pitchReader.getApproved(placeId);
    assert.equal(
      finalPublicProfile.summary,
      "Verified owner manages the community Pitch directly.",
    );
    assert.equal(finalPublicProfile.place.phone, "+21671000123");

    const afterOwnerUpdate = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
    });
    assert.equal(
      afterOwnerUpdate.reviewedByUserId,
      beforeOwnerUpdate.reviewedByUserId,
    );
    assert.equal(
      afterOwnerUpdate.reviewedAt?.toISOString(),
      beforeOwnerUpdate.reviewedAt?.toISOString(),
    );
    assert.equal(
      await db.placeCapabilityApplication.count({
        where: { placeId, kind: "PITCH" },
      }),
      0,
      "direct owner updates do not create parallel moderation history",
    );

    await assert.rejects(
      () =>
        pitchOwner.submitRevision(claimant.id, placeId, {
          summary: "Approved Pitch owners use direct operational saves.",
        }),
      (error: unknown) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PITCH_DIRECT_UPDATE_REQUIRED",
    );
  } finally {
    if (claimId) {
      await db.auditLog.deleteMany({ where: { entityId: claimId } });
    }
    if (placeId) {
      await db.auditLog.deleteMany({ where: { entityId: placeId } });
      await db.placeCapabilityApplication.deleteMany({ where: { placeId } });
      await db.placeCapability.deleteMany({ where: { placeId } });
      await db.placeOwnershipClaim.deleteMany({ where: { placeId } });
      await db.placeOwnership.deleteMany({ where: { placeId } });
      await db.place.deleteMany({ where: { id: placeId } });
    }
    await db.user.deleteMany({
      where: { id: { in: [suggester.id, claimant.id, admin.id] } },
    });
  }
});
