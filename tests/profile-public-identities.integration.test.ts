import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for profile identity integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});

const db = getDatabaseClient();

async function resetDatabase() {
  await db.webSession.deleteMany();
  await db.webCredential.deleteMany();
  await db.telegramIdentity.deleteMany();
  await db.platformRoleAssignment.deleteMany();
  await db.auditLog.deleteMany();
  await db.playerProfile.deleteMany();
  await db.userPresentation.deleteMany();
  await db.userSanction.deleteMany();
  await db.user.deleteMany();
}

async function register(base: string, homeLocation?: { countryCode: string; city: string }) {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: "passport-owner",
      password: "correct horse battery staple",
      displayUsername: "passport-owner",
      displayName: "Passport Owner",
      homeLocation,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie?.includes(`${config.SESSION_COOKIE_NAME}=`));
  return cookie;
}

async function updateProfile(
  base: string,
  cookie: string,
  input: {
    identities: Array<"PLAYER" | "FAN" | "ATHLETE" | "REFEREE">;
    refereeDirectoryOptIn?: boolean;
    homeLocation?: { countryCode: string; city: string } | null;
    player: { skillLevel: string; preferredPositions: string[] } | null;
  },
  expectedStatus = 200,
) {
  const response = await fetch(`${base}/api/v1/me/profile`, {
    method: "PATCH",
    headers: {
      cookie,
      origin: config.WEB_ORIGIN,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      username: "passport-owner",
      displayName: "Passport Owner",
      photoUrl: null,
      bio: "One canonical HOOMA Passport",
      identities: input.identities,
      refereeDirectoryOptIn: input.refereeDirectoryOptIn,
      homeLocation: input.homeLocation,
      player: input.player,
    }),
  });
  assert.equal(response.status, expectedStatus);
  return response;
}

async function publicProfile(base: string) {
  const response = await fetch(`${base}/api/public/v1/profiles/passport-owner`);
  assert.equal(response.status, 200);
  return (await response.json()) as {
    identities: string[];
    teams: { id: string; name: string }[];
    player: {
      skillLevel: string;
      preferredPositions: string[];
      overallRating: number;
    } | null;
  };
}

test("public Passport projects canonical identities and only exposes Player details for PLAYER", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const cookie = await register(base, { countryCode: "TN", city: "  Tunis " });
    const me = async () => {
      const response = await fetch(`${base}/api/v1/me/profile`, { headers: { cookie } });
      assert.equal(response.status, 200);
      return response.json();
    };
    assert.deepEqual((await me()).homeLocation, { countryCode: "TN", city: "Tunis" });
    const guest = await fetch(`${base}/api/v1/me/profile`);
    assert.equal(guest.status, 401);

    const initial = await publicProfile(base);
    assert.equal("homeLocation" in initial, false);
    assert.equal(
      "homeLocation" in (initial as unknown as { presentation: object }).presentation,
      false,
    );
    assert.deepEqual(initial.identities, []);
    assert.equal(initial.player, null);

    await updateProfile(base, cookie, {
      identities: ["FAN"],
      player: null,
    });
    const fan = await publicProfile(base);
    assert.deepEqual(fan.identities, ["FAN"]);
    assert.deepEqual((await me()).homeLocation, { countryCode: "TN", city: "Tunis" });
    for (const homeLocation of [
      { countryCode: "XX", city: "Tunis" },
      { countryCode: "TN", city: "   " },
    ]) {
      await updateProfile(base, cookie, { identities: ["FAN"], player: null, homeLocation }, 400);
    }
    assert.deepEqual((await me()).homeLocation, { countryCode: "TN", city: "Tunis" });
    await updateProfile(base, cookie, {
      identities: ["FAN"],
      player: null,
      homeLocation: { countryCode: "TN", city: "La Marsa" },
    });
    assert.deepEqual((await me()).homeLocation, { countryCode: "TN", city: "La Marsa" });
    await updateProfile(base, cookie, { identities: ["FAN"], player: null, homeLocation: null });
    assert.equal((await me()).homeLocation, null);
    assert.equal(fan.player, null);

    await updateProfile(base, cookie, { identities: ["ATHLETE"], player: null });
    const declaredAthlete = await publicProfile(base);
    assert.deepEqual(declaredAthlete.identities, ["ATHLETE"]);
    assert.equal(declaredAthlete.player, null);
    const athleteUser = await db.user.findFirstOrThrow({
      where: { presentation: { username: "passport-owner" } },
      select: { id: true },
    });
    assert.equal(
      await db.athletesMembership.count({ where: { userId: athleteUser.id } }),
      0,
      "declared Athlete identity does not require an Athletes membership",
    );

    const rolesBefore = await db.platformRoleAssignment.count({
      where: { userId: athleteUser.id },
    });
    await updateProfile(base, cookie, { identities: ["ATHLETE", "REFEREE"], player: null });
    const own = await fetch(`${base}/api/v1/me/profile`, { headers: { cookie } });
    assert.equal(own.status, 200);
    assert.deepEqual((await own.json()).identities, ["ATHLETE", "REFEREE"]);
    assert.deepEqual((await publicProfile(base)).identities, ["ATHLETE"]);
    const directory = async () => {
      const response = await fetch(`${base}/api/public/v1/profiles/directory/referees`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      return response.json();
    };
    assert.deepEqual(await directory(), { items: [], nextCursor: null });
    const refused = await fetch(`${base}/api/v1/me/profile`, {
      method: "PATCH",
      headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        username: "passport-owner",
        displayName: "Passport Owner",
        photoUrl: null,
        bio: null,
        identities: ["ATHLETE"],
        player: null,
        refereeDirectoryOptIn: true,
      }),
    });
    assert.equal(refused.status, 400);
    assert.deepEqual(await directory(), { items: [], nextCursor: null });
    await updateProfile(base, cookie, {
      identities: ["ATHLETE", "REFEREE"],
      player: null,
      refereeDirectoryOptIn: true,
    });
    const activate = () =>
      fetch(`${base}/api/v1/me/profile/identities/referee`, {
        method: "POST",
        headers: { cookie, origin: config.WEB_ORIGIN },
      });
    const optInReadback = await activate();
    assert.equal(optInReadback.status, 200);
    assert.equal((await optInReadback.json()).refereeDirectoryOptIn, true);
    const reloaded = await fetch(`${base}/api/v1/me/profile`, { headers: { cookie } });
    assert.equal((await reloaded.json()).refereeDirectoryOptIn, true);
    assert.deepEqual(await directory(), {
      items: [{ username: "passport-owner", displayName: "Passport Owner", photoUrl: null }],
      nextCursor: null,
    });
    assert.deepEqual((await publicProfile(base)).identities, ["ATHLETE"]);
    await updateProfile(base, cookie, {
      identities: ["ATHLETE", "REFEREE"],
      player: null,
      refereeDirectoryOptIn: false,
    });
    assert.deepEqual(await directory(), { items: [], nextCursor: null });
    await updateProfile(base, cookie, {
      identities: ["ATHLETE", "REFEREE"],
      player: null,
      refereeDirectoryOptIn: true,
    });
    await updateProfile(base, cookie, { identities: ["ATHLETE"], player: null });
    await updateProfile(base, cookie, { identities: ["ATHLETE", "REFEREE"], player: null });
    assert.deepEqual(await directory(), { items: [], nextCursor: null });
    assert.equal(
      await db.platformRoleAssignment.count({ where: { userId: athleteUser.id } }),
      rolesBefore,
    );

    await updateProfile(base, cookie, {
      identities: ["PLAYER", "FAN"],
      player: { skillLevel: "INTERMEDIATE", preferredPositions: ["CM", "AM"] },
    });
    const playerFan = await publicProfile(base);
    assert.deepEqual(playerFan.identities, ["PLAYER", "FAN"]);
    assert.deepEqual(playerFan.player, {
      skillLevel: "INTERMEDIATE",
      preferredPositions: ["CM", "AM"],
      overallRating: 50,
    });

    for (const response of await Promise.all([activate(), activate()])) {
      assert.equal(response.status, 200);
      const profile = await response.json();
      assert.deepEqual(profile.identities, ["PLAYER", "FAN", "REFEREE"]);
      assert.deepEqual(profile.player, playerFan.player);
      assert.equal(profile.refereeDirectoryOptIn, false);
    }
    assert.deepEqual(await directory(), { items: [], nextCursor: null });

    await updateProfile(base, cookie, { identities: [], player: null });
    const ghostRider = await publicProfile(base);
    assert.deepEqual(ghostRider.identities, []);
    assert.equal(ghostRider.player, null);

    const user = await db.user.findFirst({
      where: { presentation: { username: "passport-owner" } },
      select: { identities: true, playerProfile: { select: { userId: true } } },
    });
    assert.ok(user);
    assert.deepEqual(user.identities, []);
    assert.ok(user.playerProfile);

    const userId = user.playerProfile.userId;
    try {
      const [publicCommunity, privateCommunity] = await db.$transaction(
        (["PUBLIC", "PRIVATE"] as const).map((visibility) =>
          db.community.create({
            data: {
              slug: `passport-fixture-${visibility.toLowerCase()}`,
              name: `Passport ${visibility} community`,
              visibility,
              createdByUserId: userId,
            },
          }),
        ),
      );
      assert.ok(publicCommunity && privateCommunity);
      const teams = await db.$transaction(
        [
          { name: "Standalone", active: true },
          { name: "Public community", active: true, communityId: publicCommunity.id },
          { name: "Private community", active: true, communityId: privateCommunity.id },
          { name: "Archived", active: true, status: "ARCHIVED" as const },
          { name: "Inactive membership", active: false },
        ].map(({ name, active, communityId, status }) =>
          db.team.create({
            data: {
              slug: `passport-fixture-${name.toLowerCase().replaceAll(" ", "-")}`,
              name,
              communityId: communityId ?? null,
              status: status ?? "ACTIVE",
              createdByUserId: userId,
              players: { create: { userId, active, positions: [] } },
            },
          }),
        ),
      );

      const visible = (await publicProfile(base)).teams.map(({ id }) => id).sort();
      assert.deepEqual(
        visible,
        teams
          .slice(0, 2)
          .map(({ id }) => id)
          .sort(),
      );
    } finally {
      await db.team.deleteMany({ where: { createdByUserId: userId } });
      await db.community.deleteMany({ where: { createdByUserId: userId } });
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("foreground usage awards one weighted outcome per signed-in eligible account", async () => {
  await resetDatabase();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const open = (cookie?: string) =>
    fetch(`${base}/api/v1/me/active-day`, {
      method: "POST",
      headers: { origin: config.WEB_ORIGIN, ...(cookie ? { cookie } : {}) },
    });

  try {
    assert.equal((await open()).status, 401);
    const cookie = await register(base);
    const user = await db.user.findFirstOrThrow({
      where: { presentation: { username: "passport-owner" } },
    });

    assert.equal((await open(cookie)).status, 204);
    assert.equal(await db.userActiveDay.count({ where: { userId: user.id } }), 0);
    await updateProfile(base, cookie, {
      identities: ["ATHLETE", "PLAYER"],
      player: { skillLevel: "INTERMEDIATE", preferredPositions: ["ST"] },
    });

    const opens = await Promise.all([open(cookie), open(cookie), open(cookie)]);
    assert.deepEqual(
      opens.map((response) => response.status),
      [204, 204, 204],
    );
    assert.equal(await db.userActiveDay.count({ where: { userId: user.id } }), 1);
    assert.equal((await publicProfile(base)).player?.overallRating, 75);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});
