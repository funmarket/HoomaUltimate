import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import type { ObjectStorage, StoredObject, StoredObjectDescriptor } from "@hooma/storage";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Team media integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  MEDIA_STORAGE_SCOPE: "development",
});
const db = getDatabaseClient();

class MemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, StoredObject>();

  async put(key: string, body: Uint8Array, contentType: string): Promise<StoredObjectDescriptor> {
    const stored = { key, body: new Uint8Array(body), contentType, sizeBytes: body.byteLength };
    this.objects.set(key, stored);
    return { key, contentType, sizeBytes: body.byteLength };
  }

  async get(key: string): Promise<StoredObject> {
    const object = this.objects.get(key);
    if (!object) throw new Error("object not found");
    return object;
  }

  async remove(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

async function resetDatabase() {
  await db.teamGame.deleteMany();
  await db.teamChallengeMessage.deleteMany();
  await db.teamChallenge.deleteMany();
  await db.teamLineupSlot.deleteMany();
  await db.teamLineup.deleteMany();
  await db.teamCapabilityGrant.deleteMany();
  await db.teamResponsibilityAssignment.deleteMany();
  await db.teamPlayer.deleteMany();
  await db.team.deleteMany();
  await db.communityMembership.deleteMany();
  await db.community.deleteMany();
  await db.webSession.deleteMany();
  await db.webCredential.deleteMany();
  await db.telegramIdentity.deleteMany();
  await db.platformRoleAssignment.deleteMany();
  await db.auditLog.deleteMany();
  await db.userPresentation.deleteMany();
  await db.userSanction.deleteMany();
  await db.user.deleteMany();
}

async function register(base: string, username = "team_media_owner") {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  return cookie;
}

function memberHeaders(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

test("Team logo and banner URLs persist through creation, editing, and public read-back", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const cookie = await register(base);
    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(cookie),
      body: JSON.stringify({ name: "Team Media Houma" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    const createResponse = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(cookie),
      body: JSON.stringify({
        communityId: community.id,
        name: "Media FC",
        badgeUrl: "https://images.example.com/media-fc-logo.png",
        bannerUrl: "https://images.example.com/media-fc-banner.jpg",
      }),
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()) as {
      id: string;
      badgeUrl: string | null;
      bannerUrl: string | null;
    };
    assert.equal(created.badgeUrl, "https://images.example.com/media-fc-logo.png");
    assert.equal(created.bannerUrl, "https://images.example.com/media-fc-banner.jpg");

    const publicCreatedResponse = await fetch(`${base}/api/public/v1/teams/${created.id}`);
    assert.equal(publicCreatedResponse.status, 200);
    const publicCreated = (await publicCreatedResponse.json()) as {
      badgeUrl: string | null;
      bannerUrl: string | null;
    };
    assert.equal(publicCreated.badgeUrl, "https://images.example.com/media-fc-logo.png");
    assert.equal(publicCreated.bannerUrl, "https://images.example.com/media-fc-banner.jpg");

    const updateResponse = await fetch(`${base}/api/v1/teams/${created.id}`, {
      method: "PATCH",
      headers: memberHeaders(cookie),
      body: JSON.stringify({
        badgeUrl: "https://images.example.com/media-fc-logo-v2.png",
        bannerUrl: "https://images.example.com/media-fc-banner-v2.jpg",
      }),
    });
    assert.equal(updateResponse.status, 200);

    const publicUpdatedResponse = await fetch(`${base}/api/public/v1/teams/${created.id}`);
    assert.equal(publicUpdatedResponse.status, 200);
    const publicUpdated = (await publicUpdatedResponse.json()) as {
      badgeUrl: string | null;
      bannerUrl: string | null;
    };
    assert.equal(publicUpdated.badgeUrl, "https://images.example.com/media-fc-logo-v2.png");
    assert.equal(publicUpdated.bannerUrl, "https://images.example.com/media-fc-banner-v2.jpg");
  } finally {
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
  }
});

test("standalone Team keeps managed media and a private fixture never reads a replacement badge", async () => {
  await resetDatabase();
  const storage = new MemoryObjectStorage();
  const container = createContainer(config, { objectStorage: storage });
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);
  let fixtureId: string | null = null;

  try {
    const cookie = await register(base, `team_media_${suffix}`);
    const createResponse = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(cookie),
      body: JSON.stringify({
        name: `Independent Media ${suffix}`,
        badgeUrl: "https://images.example.com/independent-logo.png",
        bannerUrl: "https://images.example.com/independent-banner.jpg",
      }),
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()) as {
      id: string;
      badgeUrl: string | null;
      bannerUrl: string | null;
    };
    assert.equal(created.badgeUrl, "https://images.example.com/independent-logo.png");
    assert.equal(created.bannerUrl, "https://images.example.com/independent-banner.jpg");
    assert.equal(
      (await db.team.findUniqueOrThrow({ where: { id: created.id } })).communityId,
      null,
    );

    const image = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 20, g: 120, b: 40 } },
    })
      .png()
      .toBuffer();
    const upload = await fetch(`${base}/api/v1/teams/${created.id}/identity/badge/upload`, {
      method: "POST",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: image,
    });
    assert.equal(upload.status, 201);

    const bannerUpload = await fetch(`${base}/api/v1/teams/${created.id}/identity/banner/upload`, {
      method: "POST",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: image,
    });
    assert.equal(bannerUpload.status, 201);

    const publicReadback = await fetch(
      `${base}/api/public/v1/teams/${created.id}/identity/badge/content`,
    );
    assert.equal(publicReadback.status, 200);
    assert.equal(publicReadback.headers.get("content-type"), "image/webp");
    assert.ok((await publicReadback.arrayBuffer()).byteLength > 0);

    const publicBannerReadback = await fetch(
      `${base}/api/public/v1/teams/${created.id}/identity/banner/content`,
    );
    assert.equal(publicBannerReadback.status, 200);
    assert.equal(publicBannerReadback.headers.get("content-type"), "image/webp");
    assert.ok((await publicBannerReadback.arrayBuffer()).byteLength > 0);

    const publicTeam = await fetch(`${base}/api/public/v1/teams/${created.id}`);
    assert.equal(publicTeam.status, 200);

    const actor = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: `team_media_${suffix}` },
    });
    await db.user.update({ where: { id: actor.userId }, data: { identities: ["REFEREE"] } });
    const createFixture = await fetch(`${base}/api/v1/officiating/private`, {
      method: "POST",
      headers: memberHeaders(cookie),
      body: JSON.stringify({
        homeTeamId: created.id,
        awayName: "External",
        rosterMode: "TEAM_ONLY",
        home: [],
        away: [],
        consentAttested: true,
      }),
    });
    assert.equal(createFixture.status, 201, await createFixture.clone().text());
    fixtureId = ((await createFixture.json()) as { id: string }).id;
    const snapshot = await db.officiatingPrivateFixture.findUniqueOrThrow({
      where: { id: fixtureId },
    });
    assert.match(snapshot.homeBadgeUrl ?? "", /\/identity\/badge\/content\?snapshot=[a-f0-9]{64}$/);
    assert.equal((await fetch(`${base}${snapshot.homeBadgeUrl}`)).status, 200);
    const replacement = await fetch(`${base}/api/v1/teams/${created.id}/identity/badge/upload`, {
      method: "POST",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: image,
    });
    assert.equal(replacement.status, 201);
    assert.equal((await fetch(`${base}${snapshot.homeBadgeUrl}`)).status, 404);
    assert.equal(
      (await fetch(`${base}/api/public/v1/teams/${created.id}/identity/badge/content`)).status,
      200,
    );
  } finally {
    if (fixtureId) {
      await db.officiatingMatch.deleteMany({ where: { privateFixtureId: fixtureId } });
      await db.officiatingPrivateFixture.delete({ where: { id: fixtureId } });
    }
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
  }
});

test("a private-Community Team is readable and its image deliverable only to its managers and active players", async () => {
  await resetDatabase();
  const storage = new MemoryObjectStorage();
  const app = createApp(config, createContainer(config, { objectStorage: storage }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);

  try {
    const owner = await register(base, `private_owner_${suffix}`);
    const stranger = await register(base, `private_stranger_${suffix}`);
    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(owner),
      body: JSON.stringify({ name: `Private Houma ${suffix}`, visibility: "PRIVATE" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };
    const teamResponse = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(owner),
      body: JSON.stringify({ communityId: community.id, name: `Private FC ${suffix}` }),
    });
    assert.equal(teamResponse.status, 201);
    const team = (await teamResponse.json()) as { id: string };
    const image = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 30, b: 30 } },
    })
      .png()
      .toBuffer();
    const upload = await fetch(`${base}/api/v1/teams/${team.id}/identity/badge/upload`, {
      method: "POST",
      headers: { cookie: owner, origin: config.WEB_ORIGIN, "content-type": "image/png" },
      body: image,
    });
    assert.equal(upload.status, 201);

    // The manager reads the Team and its image; the public routes stay closed.
    const managed = await fetch(`${base}/api/v1/teams/${team.id}/control`, {
      headers: memberHeaders(owner),
    });
    assert.equal(managed.status, 200);
    const content = await fetch(`${base}/api/v1/teams/${team.id}/identity/badge/content`, {
      headers: memberHeaders(owner),
    });
    assert.equal(content.status, 200);
    assert.equal(content.headers.get("content-type"), "image/webp");
    assert.ok((await content.arrayBuffer()).byteLength > 0);
    assert.equal((await fetch(`${base}/api/public/v1/teams/${team.id}`)).status, 404);
    assert.equal(
      (await fetch(`${base}/api/public/v1/teams/${team.id}/identity/badge/content`)).status,
      404,
    );

    // Member reads point at the authenticated route; an active player (not a manager) sees the
    // image too, while a former player does not.
    const managedList = (await (
      await fetch(`${base}/api/v1/teams/managed`, { headers: memberHeaders(owner) })
    ).json()) as { id: string; badgeUrl: string | null }[];
    assert.equal(
      managedList.find((row) => row.id === team.id)?.badgeUrl,
      `/api/v1/teams/${team.id}/identity/badge/content`,
    );
    const player = await register(base, `private_player_${suffix}`);
    const credential = await db.webCredential.findFirstOrThrow({
      where: { loginUsername: { contains: `private_player_${suffix}` } },
    });
    const row = await db.teamPlayer.create({
      data: { teamId: team.id, userId: credential.userId, positions: [] },
    });
    const mine = (await (
      await fetch(`${base}/api/v1/teams/mine`, { headers: memberHeaders(player) })
    ).json()) as { id: string; badgeUrl: string | null }[];
    assert.equal(
      mine.find((entry) => entry.id === team.id)?.badgeUrl,
      `/api/v1/teams/${team.id}/identity/badge/content`,
    );
    const playerImage = await fetch(`${base}/api/v1/teams/${team.id}/identity/badge/content`, {
      headers: memberHeaders(player),
    });
    assert.equal(playerImage.status, 200);
    await db.teamPlayer.update({
      where: { id: row.id },
      data: { active: false, leftAt: new Date() },
    });
    assert.equal(
      (
        await fetch(`${base}/api/v1/teams/${team.id}/identity/badge/content`, {
          headers: memberHeaders(player),
        })
      ).status,
      404,
    );

    // A signed-in stranger gets neither the managed read nor the image.
    for (const path of ["control", "identity/badge/content"]) {
      const denied = await fetch(`${base}/api/v1/teams/${team.id}/${path}`, {
        headers: memberHeaders(stranger),
      });
      assert.equal(denied.status, 404, path);
    }
  } finally {
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
  }
});
