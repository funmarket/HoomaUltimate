import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@hooma/database";
import { loadApiConfig } from "@hooma/config";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Pitch owner profile integration");
const db = getDatabaseClient();
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});

test("Pitch profile uses canonical verified ownership, private defaults, independent preferences and live revocation", async () => {
  const container = createContainer(config);
  const user = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const username = `pitch-owner-${randomUUID().slice(0, 10)}`;
  const ids: string[] = [];
  try {
    await db.userPresentation.create({
      data: { userId: user.id, username, displayName: "Venue owner" },
    });
    for (let i = 0; i < 29; i++) {
      const place = await db.place.create({
        data: {
          name: `Venue ${i}`,
          slug: `profile-${randomUUID()}`,
          address: `Venue address ${i}`,
          phone: "+21612345678",
          email: "venue@example.test",
          suggestedByUserId: user.id,
          moderationStatus: "APPROVED",
          archivedAt: i === 26 ? new Date() : null,
          capabilities: {
            create: {
              kind: "PITCH",
              status: i === 27 ? "PENDING" : "APPROVED",
              summary: "Profile venue fixture",
              hourlyRateMinor: 0,
              currency: "TND",
              ...(i === 27 ? {} : { reviewedByUserId: user.id }),
            },
          },
          ownerships: {
            create: { userId: i === 28 ? outsider.id : user.id, verifiedByUserId: user.id },
          },
        },
      });
      ids.push(place.id);
    }
    const mine = await container.pitchOwnerProfileService.mine(user.id);
    assert.equal(mine.places.length, 25);
    assert.ok(mine.nextCursor);
    const next = await container.pitchOwnerProfileService.mine(user.id, mine.nextCursor);
    assert.equal(next.places.length, 1);
    assert.equal(next.nextCursor, null);
    assert.equal(new Set([...mine.places, ...next.places].map((p) => p.id)).size, 26);
    assert.deepEqual(await container.pitchOwnerProfileService.publicProfile(username), {
      places: [],
      nextCursor: null,
    });
    assert.deepEqual(await container.pitchOwnerProfileService.publicProfile("missing-user"), {
      places: [],
      nextCursor: null,
    });

    await container.identityService.updateProfileVisibility(user.id, {
      showDriverStatusOnPublicProfile: true,
    });
    await container.identityService.updateProfileVisibility(user.id, {
      showPitchOwnershipOnPublicProfile: true,
    });
    let visibility = await container.identityService.profileVisibility(user.id);
    assert.equal(visibility.showDriverStatusOnPublicProfile, true);
    assert.equal(visibility.showPitchOwnershipOnPublicProfile, true);
    const publicPage = await container.pitchOwnerProfileService.publicProfile(
      username.toUpperCase(),
    );
    assert.equal(publicPage.places.length, 25);
    assert.equal(publicPage.places[0]?.phone, "+21612345678");
    assert.equal("userId" in publicPage.places[0]!, false);
    assert.equal("verifiedByUserId" in publicPage.places[0]!, false);

    await db.placeOwnership.updateMany({
      where: { userId: user.id },
      data: { revokedAt: new Date() },
    });
    assert.deepEqual(await container.pitchOwnerProfileService.publicProfile(username), {
      places: [],
      nextCursor: null,
    });
    assert.deepEqual(await container.pitchOwnerProfileService.mine(user.id), {
      places: [],
      nextCursor: null,
    });
    await container.identityService.updateProfileVisibility(user.id, {
      showPitchOwnershipOnPublicProfile: false,
    });
    visibility = await container.identityService.profileVisibility(user.id);
    assert.equal(visibility.showDriverStatusOnPublicProfile, true);
    assert.equal(await db.placeOwnership.count({ where: { userId: user.id } }), 28);
  } finally {
    await db.place.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: [user.id, outsider.id] } } });
  }
});
