import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { pitchPlaceReservationGuard } from "../apps/api/src/modules/pitch/infrastructure/pitch-place-reservation-guard.persistence.js";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";

const db = getDatabaseClient();

function pitchInput(suffix: string, submissionOrigin: "OWNER" | "FANHUB") {
  return {
    place: {
      name: `Pitch Origin ${suffix}`,
      address: `41 Origin Street ${suffix}`,
      city: "Tunis",
      houma: "El Menzah",
      latitude: null,
      longitude: null,
      phone: null,
      email: null,
      websiteUrl: null,
      imageUrl: null,
      imageUrls: [],
      description: "Canonical Pitch submission provenance integration test.",
      category: "Football pitch",
      menuItems: [],
      submissionOrigin,
    },
  };
}

async function cleanup(placeIds: readonly string[], userIds: readonly string[]) {
  if (placeIds.length) {
    await db.placeCapabilityApplication.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.placeCapability.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.placeOwnershipClaim.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.placeOwnership.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.placeImage.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.placeMenuItem.deleteMany({
      where: { placeId: { in: [...placeIds] } },
    });
    await db.place.deleteMany({
      where: { id: { in: [...placeIds] } },
    });
  }

  if (userIds.length) {
    await db.user.deleteMany({ where: { id: { in: [...userIds] } } });
  }
}

test("FANHUB Pitch submission preserves provenance without ownership", async () => {
  const suffix = `fanhub-${Date.now().toString(36)}`;
  const suggester = await db.user.create({ data: {} });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  let placeId: string | null = null;

  try {
    const result = await repository.suggestPlace(suggester.id, pitchInput(suffix, "FANHUB"));
    assert.equal(result.outcome, "CREATED");
    placeId = result.place.id;

    const place = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { submissionOrigin: true },
    });
    assert.equal(place.submissionOrigin, "FANHUB");
    assert.equal(await db.placeOwnershipClaim.count({ where: { placeId } }), 0);
    assert.equal(await db.placeOwnership.count({ where: { placeId, revokedAt: null } }), 0);

    const capability = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
      select: { status: true, hourlyRateMinor: true, currency: true },
    });
    assert.deepEqual(capability, {
      status: "PENDING",
      hourlyRateMinor: null,
      currency: null,
    });
  } finally {
    await cleanup(placeId ? [placeId] : [], [suggester.id]);
  }
});

test("OWNER Pitch submission creates pending claim without verified ownership", async () => {
  const suffix = `owner-${Date.now().toString(36)}`;
  const owner = await db.user.create({ data: {} });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  let placeId: string | null = null;

  try {
    const result = await repository.suggestPlace(owner.id, pitchInput(suffix, "OWNER"));
    assert.equal(result.outcome, "CREATED");
    placeId = result.place.id;

    const place = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { submissionOrigin: true },
    });
    assert.equal(place.submissionOrigin, "OWNER");

    const claims = await db.placeOwnershipClaim.findMany({
      where: { placeId },
      select: { claimantUserId: true, status: true },
    });
    assert.deepEqual(claims, [{ claimantUserId: owner.id, status: "PENDING" }]);
    assert.equal(
      await db.placeOwnership.count({ where: { placeId, revokedAt: null } }),
      0,
      "OWNER provenance must not grant verified authority before App review",
    );

    const capability = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
      select: { status: true, hourlyRateMinor: true, currency: true },
    });
    assert.deepEqual(capability, {
      status: "PENDING",
      hourlyRateMinor: null,
      currency: null,
    });
  } finally {
    await cleanup(placeId ? [placeId] : [], [owner.id]);
  }
});

test("duplicate OWNER intent preserves existing provenance and authority state", async () => {
  const suffix = `duplicate-${Date.now().toString(36)}`;
  const fanHubUser = await db.user.create({ data: {} });
  const ownerUser = await db.user.create({ data: {} });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  let placeId: string | null = null;

  try {
    const first = await repository.suggestPlace(fanHubUser.id, pitchInput(suffix, "FANHUB"));
    assert.equal(first.outcome, "CREATED");
    placeId = first.place.id;

    const second = await repository.suggestPlace(ownerUser.id, {
      ...pitchInput(suffix, "OWNER"),
      listingDetails: {
        environment: "INDOOR",
        surfaceType: "HARD_SURFACE",
        formats: ["ELEVEN_V_ELEVEN"],
        facilities: ["ROOF"],
      },
    });
    assert.equal(second.outcome, "EXISTING");
    assert.equal(second.place.id, placeId);
    assert.equal(second.place.hasApprovedPitch, false);

    assert.equal(
      await db.place.count({
        where: {
          name: `Pitch Origin ${suffix}`,
          address: `41 Origin Street ${suffix}`,
        },
      }),
      1,
    );

    const place = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { submissionOrigin: true },
    });
    assert.equal(place.submissionOrigin, "FANHUB");
    assert.equal(
      await db.placeOwnershipClaim.count({
        where: { placeId, claimantUserId: ownerUser.id },
      }),
      0,
      "duplicate OWNER intent must use the explicit claim flow instead of silently creating authority",
    );
    assert.equal(
      await db.placeOwnership.count({
        where: { placeId, userId: ownerUser.id, revokedAt: null },
      }),
      0,
    );
    assert.equal(await db.placeCapability.count({ where: { placeId, kind: "PITCH" } }), 1);
    const capability = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
      select: { listingDetails: true },
    });
    assert.equal(
      capability.listingDetails,
      null,
      "duplicate suggestions cannot attach details to an existing Pitch",
    );

    await db.place.update({ where: { id: placeId }, data: { moderationStatus: "APPROVED" } });
    const places = new PrismaPlaceRepository(db, new PrismaAuditWriter(db));
    assert.equal((await places.getApproved(placeId))?.hasApprovedPitch, false);
    await db.placeCapability.update({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
      data: { status: "APPROVED" },
    });
    const approvedDuplicate = await repository.suggestPlace(
      ownerUser.id,
      pitchInput(suffix, "OWNER"),
    );
    assert.equal(approvedDuplicate.place.id, placeId);
    assert.equal(approvedDuplicate.place.hasApprovedPitch, true);
    assert.equal((await places.getApproved(placeId))?.hasApprovedPitch, true);
  } finally {
    await cleanup(placeId ? [placeId] : [], [fanHubUser.id, ownerUser.id]);
  }
});

test("duplicate OWNER Pitch intent on an approved non-Pitch Place does not invent a Pitch capability", async () => {
  const suffix = `place-without-pitch-${Date.now().toString(36)}`;
  const placeSubmitter = await db.user.create({ data: {} });
  const owner = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `existing-place-${suffix}`,
      name: `Pitch Origin ${suffix}`,
      address: `41 Origin Street ${suffix}`,
      suggestedByUserId: placeSubmitter.id,
      moderationStatus: "APPROVED",
      submissionOrigin: "FANHUB",
    },
    select: { id: true, submissionOrigin: true },
  });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));

  try {
    const result = await repository.suggestPlace(owner.id, pitchInput(suffix, "OWNER"));
    assert.equal(result.outcome, "EXISTING");
    assert.equal(result.place.id, place.id);
    assert.equal(result.status, "APPROVED");
    assert.equal(result.archivedAt, null);
    assert.equal(result.place.hasApprovedPitch, false);
    const places = new PrismaPlaceRepository(db, new PrismaAuditWriter(db));
    assert.equal((await places.getApproved(place.id))?.hasApprovedPitch, false);
    assert.equal(
      await db.placeCapability.count({
        where: { placeId: place.id, kind: "PITCH" },
      }),
      0,
      "a duplicate suggestion must not silently create an unreviewed Pitch capability",
    );
    assert.equal(await db.placeOwnershipClaim.count({ where: { placeId: place.id } }), 0);
    assert.equal(
      (
        await db.place.findUniqueOrThrow({
          where: { id: place.id },
          select: { submissionOrigin: true },
        })
      ).submissionOrigin,
      place.submissionOrigin,
    );
  } finally {
    await cleanup([place.id], [placeSubmitter.id, owner.id]);
  }
});

test("an OWNER registration stores the detected venue zone on a new Place and never on an EXISTING match", async () => {
  const suffix = `zone-${Date.now().toString(36)}`;
  const first = await db.user.create({ data: {} });
  const second = await db.user.create({ data: {} });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  let placeId: string | null = null;

  try {
    const created = await repository.suggestPlace(first.id, {
      ...pitchInput(suffix, "OWNER"),
      venueLocation: { countryCode: "TN", timezone: "Africa/Tunis" },
    });
    assert.equal(created.outcome, "CREATED");
    placeId = created.place.id;
    const stored = () =>
      db.place.findUniqueOrThrow({
        where: { id: placeId! },
        select: { countryCode: true, timezone: true, moderationStatus: true },
      });
    // The Place is still pending moderation: registration grants no ownership or approval.
    assert.deepEqual(await stored(), {
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "PENDING",
    });

    // A second registration that matches the same Place must not change its zone.
    const existing = await repository.suggestPlace(second.id, {
      ...pitchInput(suffix, "OWNER"),
      venueLocation: { countryCode: "FR", timezone: "Europe/Paris" },
    });
    assert.equal(existing.outcome, "EXISTING");
    assert.deepEqual(await stored(), {
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "PENDING",
    });

    // Without a detected zone the Place is created with neither value.
    const bare = await repository.suggestPlace(first.id, pitchInput(`${suffix}-bare`, "OWNER"));
    assert.equal(bare.outcome, "CREATED");
    assert.deepEqual(
      await db.place.findUniqueOrThrow({
        where: { id: bare.place.id },
        select: { countryCode: true, timezone: true },
      }),
      { countryCode: null, timezone: null },
    );
    await cleanup([bare.place.id], []);
  } finally {
    await cleanup(placeId ? [placeId] : [], [first.id, second.id]);
  }
});

test("distinct Pitch venues sharing contact stay separate and remain editable; exact retry reuses Place", async () => {
  const suffix = randomUUID();
  const fan = await db.user.create({ data: {} });
  const other = await db.user.create({ data: {} });
  const audit = new PrismaAuditWriter(db);
  const pitches = new PrismaPitchRepository(db, audit);
  const places = new PrismaPlaceRepository(db, audit, pitchPlaceReservationGuard);
  const ids: string[] = [];
  const photoId = randomUUID();
  const phone = "+216 71 234 567";
  const websiteUrl = "https://example.test/" + suffix;
  const first = pitchInput(suffix + "-one", "OWNER");
  const second = pitchInput(suffix + "-two", "FANHUB");
  const firstInput = { ...first, place: { ...first.place, phone, websiteUrl } };
  const secondInput = { ...second, place: { ...second.place, phone, websiteUrl } };
  try {
    const a = await pitches.suggestPlace(other.id, firstInput);
    assert.equal(a.outcome, "CREATED");
    ids.push(a.place.id);
    const b = await pitches.suggestPlace(fan.id, secondInput);
    assert.equal(b.outcome, "CREATED");
    ids.push(b.place.id);
    assert.notEqual(a.place.id, b.place.id);
    const retry = await pitches.suggestPlace(fan.id, secondInput);
    assert.equal(retry.outcome, "EXISTING");
    assert.equal(retry.place.id, b.place.id);

    assert.equal(await places.canContributePendingPitchMedia(b.place.id, fan.id), true);
    assert.equal(await places.canContributePendingPitchMedia(b.place.id, other.id), false);
    assert.equal(await places.canContributePendingPitchMedia(a.place.id, fan.id), false);
    assert.equal(await places.canManageOwnerMedia(b.place.id, fan.id), false);
    assert.equal(await places.hasVerifiedOwnership(b.place.id, fan.id), false);
    assert.equal(await pitches.getApprovedByPlace(b.place.id), null);
    await places.prepareImageUpload(b.place.id, photoId, "fixture/" + photoId);
    await assert.rejects(
      () => places.addPreparedImage(b.place.id, photoId, "fixture/" + photoId, 4, other.id),
      /Pending Pitch contributor access required/,
    );
    const added = await places.addPreparedImage(
      b.place.id,
      photoId,
      "fixture/" + photoId,
      4,
      fan.id,
    );
    assert.equal(added.id, photoId);
    assert.deepEqual(
      (await places.reorderImages(b.place.id, [photoId], fan.id)).map((image) => image.id),
      [photoId],
    );
    await db.place.update({ where: { id: b.place.id }, data: { moderationStatus: "APPROVED" } });
    await db.placeCapability.update({
      where: { placeId_kind: { placeId: b.place.id, kind: "PITCH" } },
      data: { status: "APPROVED" },
    });
    assert.equal(await places.canContributePendingPitchMedia(b.place.id, fan.id), false);
    await assert.rejects(
      () => places.reorderImages(b.place.id, [photoId], fan.id),
      /Pending Pitch contributor access required/,
    );
    const updated = await places.updatePitchListing(b.place.id, fan.id, {
      address: "Updated venue address " + suffix,
    });
    assert.equal(updated?.address, "Updated venue address " + suffix);
    assert.equal(updated?.phone, phone);
    assert.equal(updated?.submissionOrigin, "FANHUB");
    assert.equal(
      (await pitches.listApproved("FANHUB")).some((row) => row.place.id === b.place.id),
      true,
    );
  } finally {
    await db.outboxEvent.deleteMany({ where: { id: photoId } });
    await cleanup(ids, [fan.id, other.id]);
  }
});
