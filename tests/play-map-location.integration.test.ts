import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for Formation integrity integration tests");
}

// A stand-in geocoder: it knows one street and one city.
const places: Record<string, [number, number]> = {
  "Rue 5, Ariana": [36.861, 10.195],
  Ariana: [36.8625, 10.1956],
};
const geocoder = createServer((request, response) => {
  const query = new URL(request.url!, "http://geocoder").searchParams.get("q") ?? "";
  const found = places[query];
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify(
      found
        ? [{ lat: String(found[0]), lon: String(found[1]), display_name: query, address: {} }]
        : [],
    ),
  );
});
await new Promise<void>((resolve) => geocoder.listen(0, "127.0.0.1", resolve));
const geocoderPort = (geocoder.address() as { port: number }).port;

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  RIDE_NOMINATIM_BASE_URL: `http://127.0.0.1:${geocoderPort}`,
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

test("a game pins its address for the public map, falls back to the city, and needs a venue", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const organizer = await register(base, "map_organizer");
    const create = (extra: Record<string, unknown>) =>
      fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(organizer.cookie),
        body: JSON.stringify({
          type: "PLAY",
          title: "Map Five",
          startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
          timezone: "Africa/Tunis",
          entryFeeMinor: 0,
          play: {
            pitchType: "FIVE_A_SIDE",
            skillLevel: "MIXED",
            format: "FIVE_V_FIVE",
            visibility: "OPEN",
          },
          ...extra,
        }),
      });
    const listed = async (query = "location=1") => {
      const response = await fetch(`${base}/api/public/v1/play/open-matches?${query}`);
      const page = (await response.json()) as { items: { id: string; mapLocation?: unknown }[] };
      return new Map(page.items.map((item) => [item.id, item.mapLocation]));
    };
    const made = async (extra: Record<string, unknown>) => {
      const response = await create(extra);
      assert.equal(response.status, 201);
      return ((await response.json()) as { id: string }).id;
    };

    assert.equal((await create({})).status, 400, "no pitch and no address");

    const manual = await create({
      address: "Rue 5, Ariana",
      play: {
        pitchType: "FIVE_A_SIDE",
        skillLevel: "MIXED",
        format: "FIVE_V_FIVE",
        visibility: "OPEN",
        venueCity: "Ariana",
        venueCountryCode: "TN",
      },
    });
    assert.equal(manual.status, 201);
    const { id: exact, playDetails } = await manual.json();
    assert.equal(playDetails.venueCity, "Ariana");
    assert.equal(playDetails.venueCountryCode, "TN");
    const place = await db.place.create({
      data: {
        slug: "registered-geography",
        name: "Registered Pitch",
        address: "Address in Kosovo",
        city: "Prizren",
        countryCode: "XK",
        moderationStatus: "APPROVED",
        suggestedByUserId: organizer.userId,
        capabilities: { create: { kind: "PITCH", status: "APPROVED" } },
      },
    });
    const registered = await create({
      placeId: place.id,
      play: {
        pitchType: "FIVE_A_SIDE",
        skillLevel: "MIXED",
        format: "FIVE_V_FIVE",
        visibility: "OPEN",
        venueCity: "Competing city",
        venueCountryCode: "FR",
      },
    });
    assert.equal(registered.status, 201);
    const registeredBody = await registered.json();
    assert.equal(registeredBody.playDetails.venueCity, "Prizren");
    assert.equal(registeredBody.playDetails.venueCountryCode, "XK");
    assert.equal(
      (await db.playEventDetails.findUniqueOrThrow({ where: { eventId: registeredBody.id } }))
        .venueCountryCode,
      null,
    );
    const movedManual = await fetch(`${base}/api/v1/events/${exact}`, {
      method: "PATCH",
      headers: headers(organizer.cookie),
      body: JSON.stringify({ address: "new manual address" }),
    });
    assert.equal(movedManual.status, 200);
    const movedDetails = (await movedManual.json()).playDetails;
    assert.equal(movedDetails.venueCity, null);
    assert.equal(movedDetails.venueCountryCode, null);
    await fetch(`${base}/api/v1/events/${exact}`, {
      method: "PATCH",
      headers: headers(organizer.cookie),
      body: JSON.stringify({
        address: "Rue 5, Ariana",
        play: { venueCity: "Ariana", venueCountryCode: "TN" },
      }),
    }).then(async (response) => {
      assert.equal(response.status, 200);
      assert.equal((await response.json()).playDetails.venueCity, "Ariana");
    });
    const vague = await made({ address: "behind the bakery, Ariana" });
    const unknown = await made({ address: "nowhere at all" });
    const map = await listed();
    assert.deepEqual(map.get(exact), { latitude: 36.861, longitude: 10.195, approximate: false });
    assert.deepEqual(map.get(vague), { latitude: 36.8625, longitude: 10.1956, approximate: true });
    assert.equal(map.get(unknown), undefined);
    assert.equal((await listed("limit=50")).get(exact), undefined, "only when asked for");

    // An area point is for the map only: no exact pin, so nothing to edit or navigate to.
    const detail = await fetch(`${base}/api/v1/play/matches/${vague}`, {
      headers: { cookie: organizer.cookie },
    });
    assert.equal(((await detail.json()) as { venuePin: unknown }).venuePin, null);

    const moved = await fetch(`${base}/api/v1/events/${vague}`, {
      method: "PATCH",
      headers: headers(organizer.cookie),
      body: JSON.stringify({ address: "Rue 5, Ariana" }),
    });
    assert.equal(moved.status, 200);
    assert.deepEqual((await listed()).get(vague), {
      latitude: 36.861,
      longitude: 10.195,
      approximate: false,
    });
  } finally {
    server.close();
    geocoder.close();
    await db.$disconnect();
  }
});
