import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PitchModerationService } from "../apps/api/src/modules/pitch/application/pitch-moderation.service.js";
import { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";

const db = getDatabaseClient();

test("verified Pitch owners update an approved profile directly without erasing review history", async () => {
  const suffix = Date.now().toString(36);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const reviewedAt = new Date("2026-01-02T03:04:05.000Z");
  const place = await db.place.create({
    data: {
      slug: `pitch-owner-update-${suffix}`,
      name: `Pitch Owner Update ${suffix}`,
      address: "8 Operations Road",
      city: "Tunis",
      houma: "El Menzah",
      moderationStatus: "APPROVED",
      suggestedByUserId: outsider.id,
      reviewedByUserId: admin.id,
      reviewedAt,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Original approved offer.",
          hourlyRateMinor: 50_000,
          currency: "TND",
          reviewedByUserId: admin.id,
          reviewedAt,
        },
      },
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
    },
    include: { capabilities: true },
  });
  const capability = place.capabilities[0]!;
  const rejectedApplication = await db.placeCapabilityApplication.create({
    data: {
      placeId: place.id,
      applicantUserId: owner.id,
      kind: "PITCH",
      summary: "Historical rejected offer.",
      hourlyRateMinor: 55_000,
      currency: "TND",
      status: "REJECTED",
      reviewedByUserId: admin.id,
      reviewedAt,
      reviewNote: "Kept as immutable review history",
    },
  });

  const authorizer: PlatformAdminAccessPort = {
    async isPlatformAdmin(userId) {
      return userId === admin.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  const placeService = new PlaceService(new PrismaPlaceRepository(db), authorizer, {
    resolve: async (value) => value,
  });
  const ownerService = new PitchOwnerService(repository, placeService, authorizer);

  try {
    const updated = await ownerService.updateApprovedProfile(owner.id, place.id, {
      summary: "Owner-managed daily operations and facilities.",
      hourlyRateMinor: 72_500,
      currency: "EUR",
    });

    assert.equal(updated.id, capability.id);
    assert.equal(updated.summary, "Owner-managed daily operations and facilities.");
    assert.equal(updated.hourlyRateMinor, 72_500);
    assert.equal(updated.currency, "EUR");

    const publicPitch = await new ApprovedPitchReader(repository).getApproved(place.id);
    assert.equal(publicPitch.summary, updated.summary);
    assert.equal(publicPitch.hourlyRateMinor, 72_500);
    assert.equal(publicPitch.currency, "EUR");

    const persisted = await db.placeCapability.findUnique({ where: { id: capability.id } });
    assert.equal(persisted?.reviewedByUserId, admin.id);
    assert.equal(persisted?.reviewedAt?.toISOString(), reviewedAt.toISOString());
    assert.equal(
      await db.placeCapabilityApplication.count({ where: { id: rejectedApplication.id } }),
      1,
    );
    assert.equal(
      await db.auditLog.count({
        where: {
          action: "PITCH_OPERATIONAL_PROFILE_UPDATED",
          entityType: "PlaceCapability",
          entityId: capability.id,
        },
      }),
      1,
    );

    await assert.rejects(
      () =>
        ownerService.updateApprovedProfile(outsider.id, place.id, {
          summary: "Outsider tries to change this offer.",
          hourlyRateMinor: 80_000,
          currency: "TND",
        }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 403 &&
        error.code === "VERIFIED_PLACE_OWNER_REQUIRED",
    );

    await assert.rejects(
      () =>
        ownerService.updateApprovedProfile(admin.id, place.id, {
          summary: "Admin remains view only for owner operations.",
          hourlyRateMinor: 80_000,
          currency: "TND",
        }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 403 &&
        error.code === "VERIFIED_PLACE_OWNER_REQUIRED",
    );

    await db.placeOwnership.updateMany({
      where: { placeId: place.id, userId: owner.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await assert.rejects(
      () =>
        ownerService.updateApprovedProfile(owner.id, place.id, {
          summary: "Revoked owner cannot update this Pitch.",
          hourlyRateMinor: 80_000,
          currency: "TND",
        }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 403 &&
        error.code === "VERIFIED_PLACE_OWNER_REQUIRED",
    );
  } finally {
    await db.auditLog.deleteMany({ where: { entityId: capability.id } });
    await db.placeCapabilityApplication.deleteMany({ where: { placeId: place.id } });
    await db.placeCapability.deleteMany({ where: { placeId: place.id } });
    await db.placeOwnership.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, outsider.id] } } });
  }
});

test("Pitch profile updates are blocked only for their own pending review and preserve all cases", async () => {
  const suffix = Date.now().toString(36);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const authorizer: PlatformAdminAccessPort = {
    async isPlatformAdmin(userId) {
      return userId === admin.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  const placeService = new PlaceService(new PrismaPlaceRepository(db), authorizer, {
    resolve: async (value) => value,
  });
  const ownerService = new PitchOwnerService(repository, placeService, authorizer);
  const moderation = new PitchModerationService(repository, authorizer);
  const placeIds: string[] = [];
  const applicationIds: string[] = [];
  const capabilityIds: string[] = [];

  async function approvedPlace(index: number) {
    const place = await db.place.create({
      data: {
        slug: `pitch-pending-case-${suffix}-${index}`,
        name: `Pitch Pending Case ${suffix} ${index}`,
        address: `${index} Queue Road`,
        city: "Tunis",
        houma: "El Menzah",
        moderationStatus: "APPROVED",
        suggestedByUserId: owner.id,
        reviewedByUserId: admin.id,
        reviewedAt: new Date(),
        capabilities: {
          create: {
            kind: "PITCH",
            status: "APPROVED",
            summary: "Existing approved offer.",
            hourlyRateMinor: 50_000,
            currency: "TND",
            reviewedByUserId: admin.id,
            reviewedAt: new Date(),
          },
        },
        ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      },
      include: { capabilities: true },
    });
    placeIds.push(place.id);
    capabilityIds.push(place.capabilities[0]!.id);
    return place;
  }

  try {
    const noPending = await approvedPlace(0);
    await ownerService.updateApprovedProfile(owner.id, noPending.id, {
      summary: "No pending review permits a direct owner save.",
      hourlyRateMinor: 61_000,
      currency: "TND",
    });

    const onePending = await approvedPlace(1);
    const one = await db.placeCapabilityApplication.create({
      data: {
        placeId: onePending.id,
        applicantUserId: owner.id,
        kind: "PITCH",
        summary: "Existing pending application one.",
        hourlyRateMinor: 62_000,
        currency: "TND",
      },
    });
    applicationIds.push(one.id);

    const firstOfMultiple = await approvedPlace(2);
    const first = await db.placeCapabilityApplication.create({
      data: {
        placeId: firstOfMultiple.id,
        applicantUserId: owner.id,
        kind: "PITCH",
        summary: "Existing pending application two.",
        hourlyRateMinor: 63_000,
        currency: "TND",
      },
    });
    applicationIds.push(first.id);

    const secondOfMultiple = await approvedPlace(3);
    const second = await db.placeCapabilityApplication.create({
      data: {
        placeId: secondOfMultiple.id,
        applicantUserId: owner.id,
        kind: "PITCH",
        summary: "Existing pending application three.",
        hourlyRateMinor: 64_000,
        currency: "TND",
      },
    });
    applicationIds.push(second.id);

    for (const place of [onePending, firstOfMultiple, secondOfMultiple]) {
      await assert.rejects(
        () =>
          ownerService.updateApprovedProfile(owner.id, place.id, {
            summary: "A pending review must resolve before direct updates.",
            hourlyRateMinor: 70_000,
            currency: "TND",
          }),
        (error: unknown) =>
          error instanceof AppError &&
          error.statusCode === 409 &&
          error.code === "PITCH_REVIEW_PENDING",
      );
    }

    assert.equal(
      await db.placeCapabilityApplication.count({
        where: { id: { in: applicationIds }, status: "PENDING" },
      }),
      3,
    );
    assert.deepEqual(
      await db.placeCapability.findMany({
        where: { id: { in: capabilityIds } },
        orderBy: { placeId: "asc" },
        select: { hourlyRateMinor: true },
      }),
      [
        { hourlyRateMinor: 61_000 },
        { hourlyRateMinor: 50_000 },
        { hourlyRateMinor: 50_000 },
        { hourlyRateMinor: 50_000 },
      ],
    );

    const concurrent = await Promise.allSettled([
      ownerService.updateApprovedProfile(owner.id, onePending.id, {
        summary: "Owner update racing an existing application review.",
        hourlyRateMinor: 67_000,
        currency: "EUR",
      }),
      moderation.review(admin.id, "OWNER_REVISION", one.id, {
        decision: "APPROVE",
        note: "Existing pending review remains reviewable",
      }),
    ]);
    assert.equal(concurrent[1]?.status, "fulfilled");
    if (concurrent[0]?.status === "fulfilled") {
      assert.equal(concurrent[0].value.hourlyRateMinor, 67_000);
    } else {
      assert.ok(
        concurrent[0]?.status === "rejected" &&
          concurrent[0].reason instanceof AppError &&
          concurrent[0].reason.code === "PITCH_REVIEW_PENDING",
      );
    }
    const afterReviewRace = await db.placeCapability.findFirstOrThrow({
      where: { placeId: onePending.id, kind: "PITCH" },
    });
    assert.equal(
      afterReviewRace.hourlyRateMinor,
      concurrent[0]?.status === "fulfilled" ? 67_000 : 62_000,
    );
    await ownerService.updateApprovedProfile(owner.id, onePending.id, {
      summary: "Owner saves after the pending review is resolved.",
      hourlyRateMinor: 68_000,
      currency: "EUR",
    });
    assert.equal(
      await db.placeCapabilityApplication.count({ where: { id: one.id, status: "APPROVED" } }),
      1,
    );
    assert.equal(
      await db.placeCapabilityApplication.count({
        where: { id: { in: applicationIds }, status: "PENDING" },
      }),
      2,
    );
  } finally {
    await db.auditLog.deleteMany({ where: { entityId: { in: capabilityIds } } });
    await db.placeCapabilityApplication.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.placeCapability.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.placeOwnership.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.place.deleteMany({ where: { id: { in: placeIds } } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});

test("first-time verified-owner capability onboarding still uses App review", async () => {
  const suffix = Date.now().toString(36);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-first-capability-${suffix}`,
      name: `Pitch First Capability ${suffix}`,
      address: "99 Onboarding Road",
      city: "Tunis",
      houma: "El Menzah",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      reviewedByUserId: admin.id,
      reviewedAt: new Date(),
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
    },
  });
  const authorizer: PlatformAdminAccessPort = {
    async isPlatformAdmin() {
      return false;
    },
    async requirePlatformAdmin() {},
    async can() {
      return false;
    },
    async requireCapability() {},
  };
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  const placeService = new PlaceService(new PrismaPlaceRepository(db), authorizer, {
    resolve: async (value) => value,
  });
  const ownerService = new PitchOwnerService(repository, placeService, authorizer);

  try {
    const application = await ownerService.submitRevision(owner.id, place.id, {
      summary: "First-time Pitch capability awaiting App review.",
      hourlyRateMinor: 65_000,
      currency: "TND",
    });

    assert.equal(application.status, "PENDING");
    assert.equal(
      await db.placeCapability.count({ where: { placeId: place.id, kind: "PITCH" } }),
      0,
    );
    assert.equal(
      await db.placeCapabilityApplication.count({
        where: { id: application.id, kind: "PITCH", status: "PENDING" },
      }),
      1,
    );
    await assert.rejects(
      () =>
        ownerService.updateApprovedProfile(owner.id, place.id, {
          summary: "No approved capability exists yet.",
          hourlyRateMinor: 70_000,
          currency: "TND",
        }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 409 &&
        error.code === "APPROVED_PITCH_REQUIRED",
    );
  } finally {
    await db.placeCapabilityApplication.deleteMany({ where: { placeId: place.id } });
    await db.placeCapability.deleteMany({ where: { placeId: place.id } });
    await db.placeOwnership.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});
