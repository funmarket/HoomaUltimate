import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for stadium integration tests");
const suffix = Date.now().toString(36);
const telegramId = `9${Date.now()}${Math.floor(Math.random() * 1000)}`;
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  PLATFORM_ADMIN_BOOTSTRAP_TELEGRAM_USER_ID: telegramId,
});
const db = getDatabaseClient();
const evidence = "Official competition fixture identifies this canonical venue.";
const sourceUrl = "https://federation.example.test/competitions/fixture";
const queue = "/api/v1/admin/queues/stadiums";

test("Places reviews stadiums once, with owner-only authority, and never grants Pitch rental", async () => {
  const container = createContainer(config);
  container.apiRateLimiter.consume = async () => ({
    allowed: true,
    limit: 1000,
    remaining: 999,
    retryAfterSeconds: 0,
  });
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  async function call(
    path: string,
    cookie?: string,
    body?: unknown,
    method = body ? "POST" : "GET",
  ) {
    return fetch(base + path, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        ...(cookie ? { cookie } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  const fixtureUserIds: string[] = [];
  async function register(kind: string) {
    const username = `${kind}_${suffix}`;
    const result = await call("/api/public/v1/auth/register", undefined, {
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    });
    assert.equal(result.status, 201);
    const cookie = result.headers.get("set-cookie");
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    fixtureUserIds.push(userId);
    return { cookie, userId, username };
  }

  try {
    const owner = await register("stadadmin");
    const member = await register("stadowner");
    const pitchModerator = await register("stadmanager");
    await db.telegramIdentity.create({
      data: { userId: owner.userId, telegramUserId: BigInt(telegramId) },
    });
    assert.deepEqual(await container.platformAdminService.bootstrapConfiguredOwner(telegramId), {
      status: "ready",
    });

    const venue = await db.place.create({
      data: {
        slug: `stadium-${suffix}`,
        name: `Stadium ${suffix}`,
        address: "Synthetic Stadium Address",
        city: "Tunis",
        suggestedByUserId: member.userId,
        moderationStatus: "APPROVED",
        latitude: 36.8,
        longitude: 10.2,
      },
    });
    await db.placeOwnership.create({
      data: { placeId: venue.id, userId: member.userId, verifiedByUserId: owner.userId },
    });
    assert.equal(
      (
        await call(
          `/api/v1/admin/managers/${pitchModerator.username}`,
          owner.cookie,
          {
            capabilities: ["REVIEW_PITCH_APPLICATIONS"],
          },
          "PUT",
        )
      ).status,
      200,
    );

    const query = `${queue}/places?query=${encodeURIComponent(venue.id)}`;
    const candidate = await call(query, owner.cookie);
    assert.equal(candidate.status, 200);
    assert.equal(candidate.headers.get("cache-control"), "private, no-store");
    assert.equal((await call(`${queue}/places?query=x`, owner.cookie)).status, 400);

    assert.equal((await candidate.json()).items[0]?.id, venue.id);
    assert.equal((await call(queue)).status, 401);
    for (const account of [member, pitchModerator]) {
      assert.equal((await call(query, account.cookie)).status, 403);
      assert.equal(
        (await call(queue, account.cookie, { placeId: venue.id, evidence, sourceUrl })).status,
        403,
      );
    }

    assert.equal(
      (
        await call(queue, owner.cookie, {
          placeId: venue.id,
          evidence,
          sourceUrl,
          status: "APPROVED",
        })
      ).status,
      400,
    );
    for (const badSource of [
      undefined,
      "away fixture",
      "http://federation.example.test/fixture",
      "https:///fixture.example.test",
      "https://user:secret@federation.example.test/fixture",
      "https://federation.example.test/fixture\nhttps://other.example.test",
    ]) {
      const invalid = await call(queue, owner.cookie, {
        placeId: venue.id,
        evidence,
        sourceUrl: badSource,
      });
      assert.equal(invalid.status, 400, String(badSource));
      assert.ok(
        (await invalid.json()).error.issues.some(
          (issue: { path: string[] }) => issue.path[0] === "sourceUrl",
        ),
      );
    }
    assert.equal(await db.placeCapabilityApplication.count({ where: { placeId: venue.id } }), 0);
    const propose = () => call(queue, owner.cookie, { placeId: venue.id, evidence, sourceUrl });
    assert.deepEqual(
      (await Promise.all([propose(), propose()])).map((r) => r.status).sort(),
      [201, 409],
    );
    const list = await call(queue, owner.cookie);
    assert.equal(list.status, 200);
    const pending = (await list.json()).items.find(
      (item: { place: { id: string } }) => item.place.id === venue.id,
    );
    assert.equal(pending.status, "PENDING");
    assert.equal(pending.evidence, `${sourceUrl}\n\n${evidence}`);
    assert.equal(await container.footballVenueReader.getEligible(venue.id), null);
    const decision = `${queue}/${pending.id}/decision`;
    for (const account of [member, pitchModerator]) {
      assert.equal((await call(decision, account.cookie, { decision: "APPROVE" })).status, 403);
    }
    const outcomes = await Promise.all([
      call(decision, owner.cookie, { decision: "APPROVE", note: "Reviewed fixture" }),
      call(decision, owner.cookie, { decision: "APPROVE", note: "Competing reviewer response" }),
    ]);
    assert.deepEqual(outcomes.map((outcome) => outcome.status).sort(), [200, 409]);
    const stored = await db.placeCapability.findFirstOrThrow({ where: { placeId: venue.id } });
    assert.equal(stored.kind, "STADIUM");
    assert.equal(stored.summary, `${sourceUrl}\n\n${evidence}`);
    assert.equal(stored.reviewedByUserId, owner.userId);
    assert.ok(stored.reviewedAt);
    assert.equal(stored.hourlyRateMinor, null);
    assert.equal(stored.currency, null);
    assert.equal(await db.pitchResource.count({ where: { pitchCapabilityId: stored.id } }), 0);
    assert.deepEqual(await container.footballVenueReader.getEligible(venue.id), {
      placeId: venue.id,
      latitude: 36.8,
      longitude: 10.2,
      pitch: false,
      stadium: true,
    });
    assert.equal((await call(`/api/public/v1/pitch/${venue.id}`)).status, 404);
    const directory = await call("/api/public/v1/pitch");
    assert.equal(directory.status, 200);
    assert.equal(
      (await directory.json()).some(
        (item: { place: { id: string } }) => item.place.id === venue.id,
      ),
      false,
    );
    const resource = await call(`/api/v1/pitch/${venue.id}/resources`, member.cookie, {
      name: "No stadium rental resource",
      format: "FIVE_V_FIVE",
      surfaceType: "NATURAL_GRASS",
      environment: "OUTDOOR",
    });
    assert.equal(resource.status, 409);
    const nextMonth = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const rentalSearch = await call(
      `/api/public/v1/pitch/search?placeId=${venue.id}&date=${nextMonth.slice(0, 10)}`,
    );
    assert.equal(rentalSearch.status, 200);
    assert.deepEqual((await rentalSearch.json()).items, []);
    const quote = await call(
      `/api/public/v1/pitch/${venue.id}/resources/${stored.id}/quote`,
      undefined,
      {
        startsAt: nextMonth,
        durationMinutes: 60,
      },
    );
    assert.equal(quote.status, 404);

    assert.equal(
      await db.auditLog.count({
        where: {
          actorUserId: owner.userId,
          entityId: pending.id,
          action: "STADIUM_CLASSIFICATION_APPROVED",
        },
      }),
      1,
    );
    assert.equal((await propose()).status, 409);
    // A decided proposal is not a withdrawal path.
    assert.equal((await call(decision, owner.cookie, { decision: "REJECT" })).status, 409);
    assert.equal(
      (await db.placeCapability.findUniqueOrThrow({ where: { id: stored.id } })).status,
      "APPROVED",
    );

    const duplicate = await db.place.create({
      data: {
        slug: `other-${suffix}`,
        name: venue.name,
        address: venue.address,
        suggestedByUserId: member.userId,
        moderationStatus: "APPROVED",
        latitude: 36.8,
        longitude: 10.2,
      },
    });
    assert.equal(
      (await call(queue, owner.cookie, { placeId: duplicate.id, evidence, sourceUrl })).status,
      201,
    );
    const newQueue = await call(queue, owner.cookie);
    const duplicateReview = (await newQueue.json()).items.find(
      (item: { place: { id: string } }) => item.place.id === duplicate.id,
    );
    assert.deepEqual(duplicateReview.duplicateWarning, {
      placeId: venue.id,
      matchedBy: "NAME_ADDRESS",
    });
    const duplicateDecision = `${queue}/${duplicateReview.id}/decision`;
    const denied = await call(duplicateDecision, owner.cookie, { decision: "APPROVE" });
    assert.equal(denied.status, 409);
    assert.equal((await denied.json()).error.code, "STADIUM_POSSIBLE_DUPLICATE");
    assert.equal(await container.footballVenueReader.getEligible(duplicate.id), null);
    await db.place.update({ where: { id: duplicate.id }, data: { archivedAt: new Date() } });
    assert.equal(
      (await call(duplicateDecision, owner.cookie, { decision: "APPROVE" })).status,
      409,
    );
    assert.equal(
      (
        await call(duplicateDecision, owner.cookie, {
          decision: "REJECT",
          note: "Duplicate and archived",
        })
      ).status,
      200,
    );
    const rejected = await db.placeCapabilityApplication.findUniqueOrThrow({
      where: { id: duplicateReview.id },
    });
    assert.equal(rejected.status, "REJECTED");
    assert.equal(rejected.reviewedByUserId, owner.userId);
    assert.equal(rejected.reviewNote, "Duplicate and archived");
    assert.equal(await db.placeCapability.count({ where: { placeId: duplicate.id } }), 0);
    const competing = await db.place.create({
      data: {
        slug: `race-${suffix}`,
        name: `Different stadium ${suffix}`,
        address: "Another synthetic site",
        suggestedByUserId: member.userId,
        moderationStatus: "APPROVED",
      },
    });
    assert.equal(
      (await call(queue, owner.cookie, { placeId: competing.id, evidence, sourceUrl })).status,
      201,
    );
    const competingApplication = await db.placeCapabilityApplication.findFirstOrThrow({
      where: { placeId: competing.id, kind: "STADIUM", status: "PENDING" },
    });
    const competingRoute = `${queue}/${competingApplication.id}/decision`;
    const [approval, rejection] = await Promise.all([
      call(competingRoute, owner.cookie, { decision: "APPROVE" }),
      call(competingRoute, owner.cookie, { decision: "REJECT" }),
    ]);
    assert.deepEqual([approval.status, rejection.status].sort(), [200, 409]);
    const competingReview = await db.placeCapabilityApplication.findUniqueOrThrow({
      where: { id: competingApplication.id },
    });
    assert.equal(competingReview.status, approval.ok ? "APPROVED" : "REJECTED");
    assert.equal(
      await db.placeCapability.count({ where: { placeId: competing.id, kind: "STADIUM" } }),
      approval.ok ? 1 : 0,
    );
    assert.equal(
      await db.auditLog.count({
        where: {
          entityId: competingApplication.id,
          action: { in: ["STADIUM_CLASSIFICATION_APPROVED", "STADIUM_CLASSIFICATION_REJECTED"] },
        },
      }),
      1,
    );

    await db.place.update({ where: { id: venue.id }, data: { archivedAt: new Date() } });
    assert.equal(await container.footballVenueReader.getEligible(venue.id), null);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    // This suite grants a real delegated role. Remove only its own fixtures before
    // the next suite's shared DB reset reaches the restricted grantor foreign key.
    await db.$transaction([
      db.appManagerGrant.deleteMany({
        where: { userId: { in: fixtureUserIds }, grantedByUserId: { in: fixtureUserIds } },
      }),
      db.auditLog.deleteMany({ where: { actorUserId: { in: fixtureUserIds } } }),
      db.place.deleteMany({ where: { suggestedByUserId: { in: fixtureUserIds } } }),
      db.user.deleteMany({ where: { id: { in: fixtureUserIds } } }),
    ]);
  }
});
