import assert from "node:assert/strict";
import test from "node:test";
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

async function cleanup(
  placeIds: readonly string[],
  userIds: readonly string[],
) {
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
    const result = await repository.suggestPlace(
      suggester.id,
      pitchInput(suffix, "FANHUB"),
    );
    assert.equal(result.outcome, "CREATED");
    placeId = result.place.id;

    const place = await db.place.findUniqueOrThrow({
      where: { id: placeId },
      select: { submissionOrigin: true },
    });
    assert.equal(place.submissionOrigin, "FANHUB");
    assert.equal(await db.placeOwnershipClaim.count({ where: { placeId } }), 0);
    assert.equal(
      await db.placeOwnership.count({ where: { placeId, revokedAt: null } }),
      0,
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
    await cleanup(placeId ? [placeId] : [], [suggester.id]);
  }
});

test("OWNER Pitch submission creates pending claim without verified ownership", async () => {
  const suffix = `owner-${Date.now().toString(36)}`;
  const owner = await db.user.create({ data: {} });
  const repository = new PrismaPitchRepository(db, new PrismaAuditWriter(db));
  let placeId: string | null = null;

  try {
    const result = await repository.suggestPlace(
      owner.id,
      pitchInput(suffix, "OWNER"),
    );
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
    const first = await repository.suggestPlace(
      fanHubUser.id,
      pitchInput(suffix, "FANHUB"),
    );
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
    assert.equal(
      await db.placeCapability.count({ where: { placeId, kind: "PITCH" } }),
      1,
    );
    const capability = await db.placeCapability.findUniqueOrThrow({
      where: { placeId_kind: { placeId, kind: "PITCH" } },
      select: { listingDetails: true },
    });
    assert.equal(
      capability.listingDetails,
      null,
      "duplicate suggestions cannot attach details to an existing Pitch",
    );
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
    const result = await repository.suggestPlace(
      owner.id,
      pitchInput(suffix, "OWNER"),
    );
    assert.equal(result.outcome, "EXISTING");
    assert.equal(result.place.id, place.id);
    assert.equal(result.status, "APPROVED");
    assert.equal(result.archivedAt, null);
    assert.equal(
      await db.placeCapability.count({
        where: { placeId: place.id, kind: "PITCH" },
      }),
      0,
      "a duplicate suggestion must not silently create an unreviewed Pitch capability",
    );
    assert.equal(
      await db.placeOwnershipClaim.count({ where: { placeId: place.id } }),
      0,
    );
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
    const bare = await repository.suggestPlace(
      first.id,
      pitchInput(`${suffix}-bare`, "OWNER"),
    );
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
