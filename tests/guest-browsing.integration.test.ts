import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for guest browsing tests");
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

async function serve() {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const get = async (path: string) => {
    const response = await fetch(base + path);
    return { status: response.status, text: await response.text() };
  };
  return { get, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const soon = () => new Date(Date.now() + 86_400_000);

test("A guest sees a public match in full and nothing of a private one", async () => {
  const { get, close } = await serve();
  const suffix = Math.random().toString(36).slice(2, 8);
  const organiser = await db.user.create({
    data: { presentation: { create: { username: `org_${suffix}`, displayName: "Match Host" } } },
  });
  const match = (title: string, visibility: "OPEN" | "PRIVATE", status = "PUBLISHED") =>
    db.event.create({
      data: {
        createdByUserId: organiser.id,
        type: "PLAY",
        title: `${title} ${suffix}`,
        startsAt: soon(),
        timezone: "Africa/Tunis",
        address: `12 Stadium Street ${suffix}`,
        status: status as "PUBLISHED",
        playDetails: {
          create: {
            pitchType: "FIVE_A_SIDE",
            skillLevel: "MIXED",
            format: "FIVE_V_FIVE",
            visibility,
            venueLatitude: 36.812345,
            venueLongitude: 10.123456,
          },
        },
        rsvps: { create: { userId: organiser.id, status: "CONFIRMED" } },
        formations: {
          create: {
            createdByUserId: organiser.id,
            name: `Draft ${suffix}`,
            format: "FIVE_V_FIVE",
            published: false,
          },
        },
      },
    });
  const open = await match("Open", "OPEN");
  const hidden = await match("Private", "PRIVATE");
  const cancelled = await match("Cancelled", "OPEN", "CANCELLED");
  try {
    const list = await get("/api/public/v1/play/open-matches?limit=100&available=1");
    assert.equal(list.status, 200);
    const detail = await get(`/api/public/v1/play/matches/${open.id}`);
    assert.equal(detail.status, 200);
    const event = JSON.parse(detail.text);
    assert.equal(event.title, open.title);
    assert.equal(event.address, open.address);
    assert.deepEqual(event.venuePin, { latitude: 36.812345, longitude: 10.123456 });
    assert.equal(event.creator.username, `org_${suffix}`);
    const lineup = await get(`/api/public/v1/events/${open.id}/lineup`);
    assert.equal(JSON.parse(lineup.text).players[0].presentation.displayName, "Match Host");
    // Spectators get no edit rights and never see an unpublished lineup.
    assert.deepEqual(JSON.parse(lineup.text).editableTeams, []);
    assert.equal(JSON.parse(lineup.text).lineupManager, null);
    assert.ok(!lineup.text.includes(`Draft ${suffix}`));
    const map = JSON.parse((await get(`/api/public/v1/events/${open.id}/directions`)).text);
    assert.deepEqual(map.coordinates, { latitude: 36.812345, longitude: 10.123456 });

    assert.ok(list.text.includes(open.id));
    for (const other of [hidden, cancelled]) assert.ok(!list.text.includes(other.id));

    // A private, cancelled or unknown game answers the same way, so an id reveals nothing.
    const reads = [
      (id: string) => `/api/public/v1/play/matches/${id}`,
      (id: string) => `/api/public/v1/events/${id}/lineup`,
      (id: string) => `/api/public/v1/events/${id}/directions`,
    ];
    for (const read of reads)
      for (const id of [hidden.id, cancelled.id, "unknown"]) {
        const answer = await get(read(id));
        assert.equal(answer.status, 404, read(id));
        assert.equal(JSON.parse(answer.text).error.code, "EVENT_NOT_FOUND");
      }
    // The member routes themselves still need an account.
    assert.equal((await get(`/api/v1/play/matches/${open.id}`)).status, 401);
    assert.equal((await get("/api/v1/play/open-matches")).status, 401);
  } finally {
    await db.event.deleteMany({ where: { createdByUserId: organiser.id } });
    await db.user.delete({ where: { id: organiser.id } });
    await close();
  }
});

test("A guest browses tournaments but never sees pending entries or controls", async () => {
  const { get, close } = await serve();
  const suffix = Math.random().toString(36).slice(2, 8);
  const organiser = await db.user.create({ data: {} });
  const team = (name: string) =>
    db.team.create({
      data: { slug: `${name}-${suffix}`, name: `${name} ${suffix}`, createdByUserId: organiser.id },
    });
  const [accepted, pending] = [await team("accepted"), await team("pending")];
  const cupAddress = `9 Cup Lane ${suffix}`;
  const tournament = await db.tournament.create({
    data: {
      organizerUserId: organiser.id,
      name: `Cup ${suffix}`,
      format: "FIVE_V_FIVE",
      maxTeams: 8,
      timezone: "Africa/Tunis",
      venue: { kind: "ADDRESS", address: cupAddress },
      entries: {
        create: [
          { teamId: accepted.id, registeredByUserId: organiser.id, status: "ACCEPTED" },
          { teamId: pending.id, registeredByUserId: organiser.id, status: "PENDING" },
        ],
      },
      matches: { create: { round: 1, position: 1, venueLabel: cupAddress } },
    },
    include: { matches: true },
  });
  const path = `/api/public/v1/tournaments/${tournament.id}`;
  try {
    const list = await get("/api/public/v1/tournaments?status=REGISTRATION_OPEN&limit=50");
    assert.equal(list.status, 200);
    assert.ok(list.text.includes(tournament.id));
    const detail = await get(path);
    assert.equal(detail.status, 200);
    const body = JSON.parse(detail.text);
    assert.equal(body.isOrganizer, false);
    assert.equal(body.venue.address, cupAddress);
    assert.equal(body.matches[0].venueLabel, cupAddress);
    assert.equal(body.entries.length, 1);
    assert.equal(body.entries[0].canWithdraw, false);
    assert.equal(body.entries[0].canCoach, false);
    assert.equal(body.entries[0].canManageLineup, false);
    for (const text of [list.text, detail.text])
      for (const secret of [pending.id, organiser.id])
        assert.ok(!text.includes(secret), `guest read exposed ${secret}`);
    const matchPath = `${path}/matches/${tournament.matches[0]!.id}`;
    assert.equal((await get(`${matchPath}/viewer-stats`)).status, 200);
    assert.equal((await get(`${matchPath}/result/history`)).status, 200);
    // Organizer and coach reads have no public twin.
    assert.equal((await get(`${matchPath}/team-facts`)).status, 404);
    assert.equal((await get(`/api/v1/tournaments/${tournament.id}`)).status, 401);
  } finally {
    await db.tournament.delete({ where: { id: tournament.id } });
    await db.team.deleteMany({ where: { createdByUserId: organiser.id } });
    await db.user.delete({ where: { id: organiser.id } });
    await close();
  }
});
