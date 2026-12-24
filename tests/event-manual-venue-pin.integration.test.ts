import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for Formation integrity integration tests");
}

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
  await db.eventChatMessage.deleteMany();
  await db.eventChatRoom.deleteMany();
  await db.eventCheckIn.deleteMany();
  await db.formationSlot.deleteMany();
  await db.formation.deleteMany();
  await db.eventPlayerInvite.deleteMany();
  await db.eventRsvp.deleteMany();
  await db.playEventDetails.deleteMany();
  await db.watchEventDetails.deleteMany();
  await db.event.deleteMany();
  await db.place.deleteMany();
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
  await db.user.deleteMany();
}

async function register(base: string, username: string) {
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
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie, userId: credential.userId };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

const pinStart = () => new Date(Date.now() + 2 * 60 * 60_000).toISOString();
const pinVenue = { venueName: "Municipal field", address: "Rue du Stade, Tunis" };

test("a manual venue pin is saved exactly, read by signed-in viewers, and cleared on address change", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const organizer = await register(base, "pin_organizer");
    const joined = await register(base, "pin_joined");
    const outsider = await register(base, "pin_outsider");
    const create = (play: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(organizer.cookie),
        body: JSON.stringify({
          type: "PLAY",
          title: "Pin Five",
          startsAt: pinStart(),
          timezone: "Africa/Tunis",
          entryFeeMinor: 0,
          ...pinVenue,
          ...extra,
          play: {
            pitchType: "FIVE_A_SIDE",
            skillLevel: "MIXED",
            format: "FIVE_V_FIVE",
            visibility: "OPEN",
            ...play,
          },
        }),
      });
    const point = { latitude: 36.80362981, longitude: 10.17663833 };

    // Partial or invalid coordinates are refused before anything is stored.
    for (const venuePin of [
      { latitude: 36.8 },
      { longitude: 10.1 },
      { latitude: 91, longitude: 10 },
      { latitude: 36.8, longitude: 181 },
    ]) {
      const refused = await create({ venuePin });
      assert.equal(refused.status, 400);
    }
    // A pin needs an address (the location name is optional); a HOOMA Pitch never takes one.
    assert.equal((await create({ venuePin: point }, { address: null })).status, 400);
    assert.equal((await create({ venuePin: point }, { venueName: null })).status, 201);

    const created = await create({ venuePin: point });
    assert.equal(created.status, 201);
    const eventId = ((await created.json()) as { id: string }).id;
    const row = await db.playEventDetails.findUniqueOrThrow({ where: { eventId } });
    assert.equal(row.venueLatitude, point.latitude);
    assert.equal(row.venueLongitude, point.longitude);

    await db.eventRsvp.create({ data: { eventId, userId: joined.userId, status: "CONFIRMED" } });

    const match = async (cookie: string) => {
      const response = await fetch(`${base}/api/v1/play/matches/${eventId}`, {
        headers: { cookie },
      });
      assert.equal(response.status, 200);
      return (await response.json()) as { venuePin?: unknown; address?: string | null };
    };
    assert.deepEqual((await match(organizer.cookie)).venuePin, point);
    assert.deepEqual((await match(joined.cookie)).venuePin, point);

    const directions = await fetch(`${base}/api/v1/events/${eventId}/directions`, {
      headers: { cookie: joined.cookie },
    });
    assert.equal(directions.status, 200);
    const venue = (await directions.json()) as {
      coordinates: { latitude: number; longitude: number };
      label: string;
    } | null;
    assert.deepEqual(venue?.coordinates, point);
    assert.equal(venue?.label, "Municipal field");

    // Nothing public carries the exact pin: the public read is closed for Play and the open list omits it.
    assert.equal((await fetch(`${base}/api/public/v1/events/${eventId}`)).status, 404);
    const open = await fetch(`${base}/api/v1/play/open-matches?limit=50`, {
      headers: { cookie: outsider.cookie },
    });
    assert.doesNotMatch(await open.text(), /venueLatitude|venuePin|36\.8036/);

    // The address the pin was placed for is the one it belongs to: a new address clears it.
    const moved = await fetch(`${base}/api/v1/events/${eventId}`, {
      method: "PATCH",
      headers: headers(organizer.cookie),
      body: JSON.stringify({ address: "Avenue Habib Bourguiba, Tunis" }),
    });
    assert.equal(moved.status, 200);
    const cleared = await db.playEventDetails.findUniqueOrThrow({ where: { eventId } });
    assert.equal(cleared.venueLatitude, null);
    assert.equal(cleared.venueLongitude, null);
    assert.equal((await match(organizer.cookie)).venuePin, null);

    // The organizer's normal edit flow re-pins the same game: a pin alone, a new address with its pin,
    // the same address again (which must keep the pin), and an explicit clear.
    const patch = (body: unknown) =>
      fetch(`${base}/api/v1/events/${eventId}`, {
        method: "PATCH",
        headers: headers(organizer.cookie),
        body: JSON.stringify(body),
      });
    const pinA = { latitude: 36.81, longitude: 10.18 };
    const pinB = { latitude: 36.82, longitude: 10.19 };
    assert.equal((await patch({ play: { venuePin: pinA } })).status, 200);
    assert.deepEqual((await match(organizer.cookie)).venuePin, pinA);
    const sameAddress = await patch({
      address: "Avenue Habib Bourguiba, Tunis",
      play: { venuePin: pinA },
    });
    assert.equal(sameAddress.status, 200);
    assert.equal((await patch({ address: "Avenue Habib Bourguiba, Tunis" })).status, 200);
    assert.deepEqual((await match(organizer.cookie)).venuePin, pinA);
    assert.equal(
      (await patch({ address: "Rue de Marseille, Tunis", play: { venuePin: pinB } })).status,
      200,
    );
    assert.deepEqual((await match(organizer.cookie)).venuePin, pinB);
    assert.equal((await patch({ play: { venuePin: null } })).status, 200);
    assert.equal((await match(organizer.cookie)).venuePin, null);
    assert.equal(
      (await patch({ play: { venuePin: { latitude: 91, longitude: 10 } } })).status,
      400,
    );
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await resetDatabase();
  }
});
