import assert from "node:assert/strict";
import test from "node:test";
import { eventCreateSchema } from "@hooma/contracts";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { startGm52RoutingGateway } from "./helpers/gm52-routing-gateway.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Events integration tests");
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
  await db.eventRsvp.deleteMany();
  await db.playEventDetails.deleteMany();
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
  return { cookie: cookie!, userId: credential.userId };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

test("Play event preserves capacity/waitlist, formation, check-in, temporary chat and completion", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "event_founder");
    const playerA = await register(base, "event_player_a");
    const playerB = await register(base, "event_player_b");

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ name: "Medina Matchday" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    const startsAt = new Date(Date.now() + 60 * 60_000);
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60_000);
    const eventResponse = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        communityId: community.id,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Friday Five-a-side",
        startsAt: startsAt.toISOString(),
        timezone: "Africa/Tunis",
        endsAt: endsAt.toISOString(),
        capacity: 2, // the organizer holds one seat
        waitlistEnabled: true,
        entryFeeMinor: 0,
        play: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
      }),
    });
    assert.equal(eventResponse.status, 201);
    const event = (await eventResponse.json()) as { id: string };

    const [joinA, joinB] = await Promise.all([
      fetch(`${base}/api/v1/events/${event.id}/join`, {
        method: "POST",
        headers: headers(playerA.cookie),
      }),
      fetch(`${base}/api/v1/events/${event.id}/join`, {
        method: "POST",
        headers: headers(playerB.cookie),
      }),
    ]);
    assert.equal(joinA.status, 200);
    assert.equal(joinB.status, 200);
    const resultA = (await joinA.json()) as { status: string };
    const resultB = (await joinB.json()) as { status: string };
    assert.deepEqual([resultA.status, resultB.status].sort(), ["CONFIRMED", "WAITLISTED"]);

    const confirmed = resultA.status === "CONFIRMED" ? playerA : playerB;
    const waitlisted = resultA.status === "WAITLISTED" ? playerA : playerB;
    const cancel = await fetch(`${base}/api/v1/events/${event.id}/rsvp`, {
      method: "DELETE",
      headers: headers(confirmed.cookie),
    });
    assert.equal(cancel.status, 200);
    const cancelled = (await cancel.json()) as { promotedUserId: string | null };
    assert.equal(cancelled.promotedUserId, waitlisted.userId);

    const promoted = await db.eventRsvp.findUniqueOrThrow({
      where: { eventId_userId: { eventId: event.id, userId: waitlisted.userId } },
    });
    assert.equal(promoted.status, "CONFIRMED");

    const formation = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        name: "Balanced five",
        format: "FIVE_V_FIVE",
        published: true,
        slots: [
          {
            userId: waitlisted.userId,
            team: "A",
            position: "GK",
            label: "Keeper",
            x: 10,
            y: 50,
          },
          ...Array.from({ length: 4 }, (_, index) => ({
            userId: null,
            team: "A",
            position: ["DF", "DF", "MF", "FW"][index],
            label: `A${index + 2}`,
            x: 25 + index * 15,
            y: 80 - index * 15,
          })),
          ...Array.from({ length: 5 }, (_, index) => ({
            userId: null,
            team: "B",
            position: ["GK", "DF", "DF", "MF", "FW"][index],
            label: index === 0 ? "Keeper" : `B${index + 1}`,
            x: 20 + index * 15,
            y: 20 + index * 12,
          })),
        ],
      }),
    });
    assert.equal(formation.status, 201);

    const checkIn = await fetch(`${base}/api/v1/events/${event.id}/check-in`, {
      method: "POST",
      headers: headers(waitlisted.cookie),
      body: JSON.stringify({}),
    });
    assert.equal(checkIn.status, 409, "Play players cannot self check-in");
    const organizerMark = await fetch(
      `${base}/api/v1/events/${event.id}/attendance/${waitlisted.userId}/attended`,
      { method: "PUT", headers: headers(founder.cookie) },
    );
    assert.equal(organizerMark.status, 204);
    const attended = await db.eventRsvp.findUniqueOrThrow({
      where: { eventId_userId: { eventId: event.id, userId: waitlisted.userId } },
    });
    assert.equal(attended.status, "ATTENDED");

    const chatPost = await fetch(`${base}/api/v1/events/${event.id}/chat/messages`, {
      method: "POST",
      headers: headers(waitlisted.cookie),
      body: JSON.stringify({ body: "See you on the pitch." }),
    });
    assert.equal(chatPost.status, 201);
    const chat = await fetch(`${base}/api/v1/events/${event.id}/chat`, {
      headers: { cookie: waitlisted.cookie },
    });
    assert.equal(chat.status, 200);
    type ChatRow = {
      body: string;
      isMine: boolean;
      user: { presentation: { displayName: string; username: string } | null };
    };
    const chatRow = ((await chat.json()) as ChatRow[]).at(-1);
    assert.equal(chatRow?.body, "See you on the pitch.");
    assert.equal(chatRow?.isMine, true);
    const author = await db.userPresentation.findUniqueOrThrow({
      where: { userId: waitlisted.userId },
      select: { displayName: true, username: true, photoUrl: true },
    });
    assert.deepEqual(chatRow?.user, { presentation: author }, "only the public identity is shared");
    const founderChat = await fetch(`${base}/api/v1/events/${event.id}/chat`, {
      headers: { cookie: founder.cookie },
    });
    assert.equal(((await founderChat.json()) as ChatRow[]).at(-1)?.isMine, false);

    const paidEvent = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        communityId: community.id,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Paid event not wired yet",
        startsAt: startsAt.toISOString(),
        timezone: "Africa/Tunis",
        entryFeeMinor: 1000,
        play: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
      }),
    });
    assert.equal(paidEvent.status, 409);

    const complete = await fetch(`${base}/api/v1/events/${event.id}/complete`, {
      method: "POST",
      headers: headers(founder.cookie),
    });
    assert.equal(complete.status, 200);
    const completed = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(completed.status, "COMPLETED");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("public Watch listing filters by Place before applying cursor pagination", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const creator = await register(base, "watch_pagination_creator");
    const suffix = Date.now().toString(36);
    const placeA = await db.place.create({
      data: {
        slug: `watch-page-a-${suffix}`,
        name: "Watch Page A",
        address: "10 First Street",
        moderationStatus: "APPROVED",
        suggestedByUserId: creator.userId,
      },
    });
    const placeB = await db.place.create({
      data: {
        slug: `watch-page-b-${suffix}`,
        name: "Watch Page B",
        address: "20 Second Street",
        moderationStatus: "APPROVED",
        suggestedByUserId: creator.userId,
      },
    });

    const startsAt = new Date(Date.now() + 60 * 60_000);
    async function createWatch(placeId: string, title: string, offsetMinutes: number) {
      const response = await fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(creator.cookie),
        body: JSON.stringify({
          communityId: null,
          placeId,
          type: "WATCH",
          title,
          startsAt: new Date(startsAt.getTime() + offsetMinutes * 60_000).toISOString(),
          timezone: "Africa/Tunis",
          waitlistEnabled: true,
          entryFeeMinor: 0,
          currency: "TND",
          play: null,
          watch: {
            teamOneName: `${title} Home`,
            teamTwoName: `${title} Away`,
          },
        }),
      });
      assert.equal(response.status, 201);
      return (await response.json()) as { id: string };
    }

    const firstA = await createWatch(placeA.id, "First A", 0);
    const secondA = await createWatch(placeA.id, "Second A", 30);
    await createWatch(placeB.id, "Only B", 15);

    const firstPageResponse = await fetch(
      `${base}/api/public/v1/events?type=WATCH&placeId=${placeA.id}&limit=1`,
    );
    assert.equal(firstPageResponse.status, 200);
    const firstPage = (await firstPageResponse.json()) as {
      items: { id: string; placeId: string | null }[];
      nextCursor: string | null;
    };
    assert.equal(firstPage.items.length, 1);
    assert.equal(firstPage.items[0]?.id, firstA.id);
    assert.equal(firstPage.items[0]?.placeId, placeA.id);
    assert.equal(firstPage.nextCursor, firstA.id);

    const secondPageResponse = await fetch(
      `${base}/api/public/v1/events?type=WATCH&placeId=${placeA.id}&limit=1&cursor=${firstPage.nextCursor}`,
    );
    assert.equal(secondPageResponse.status, 200);
    const secondPage = (await secondPageResponse.json()) as {
      items: { id: string; placeId: string | null }[];
      nextCursor: string | null;
    };
    assert.equal(secondPage.items.length, 1);
    assert.equal(secondPage.items[0]?.id, secondA.id);
    assert.equal(secondPage.items[0]?.placeId, placeA.id);
    assert.equal(secondPage.nextCursor, null);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("eligible Event directions reopen the canonical venue and honor visibility and cancellation", async () => {
  const gateway = await startGm52RoutingGateway();
  const routingConfig = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    WEB_ORIGIN: config.WEB_ORIGIN,
    TELEGRAM_ORIGIN: config.TELEGRAM_ORIGIN,
    TELEGRAM_BOT_TOKEN: config.TELEGRAM_BOT_TOKEN,
    HOOMA_OSRM_GATEWAY_URL: gateway.url,
    HOOMA_OSRM_TOKEN: gateway.token,
  });
  const { eventService } = createContainer(routingConfig);
  const creator = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const community = await db.community.create({
    data: {
      slug: `directions-community-${creator.id}`,
      name: "Directions Community",
      createdByUserId: creator.id,
      memberships: { create: { userId: creator.id, role: "FOUNDER" } },
    },
  });
  const point = { latitude: 36.8123456, longitude: 10.1787654 };
  const place = await db.place.create({
    data: {
      slug: `directions-venue-${creator.id}`,
      name: "Directions Venue",
      address: "12 Venue Road",
      ...point,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Directions Pitch fixture",
          hourlyRateMinor: 6000,
          currency: "TND",
        },
      },
      moderationStatus: "APPROVED",
      suggestedByUserId: creator.id,
    },
  });
  try {
    const event = await eventService.create(
      creator.id,
      eventCreateSchema.parse({
        type: "WATCH",
        placeId: place.id,
        title: "Venue directions",
        startsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        watch: { teamOneName: "Home Team", teamTwoName: "Away Team" },
      }),
    );
    assert.equal((await eventService.getVisible(event.id, creator.id)).placeId, place.id);
    const venue = await eventService.getDirectionsVenue(creator.id, event.id);
    assert.equal(venue?.address, place.address);
    assert.deepEqual(venue?.coordinates, point);
    assert.equal(venue?.routingAvailable, true);
    const origin = { latitude: 36.8, longitude: 10.17 };
    const route = await eventService.getDrivingDirections(
      creator.id,
      event.id,
      origin,
      new AbortController().signal,
    );
    assert.equal(route.ok, true);
    assert.equal(gateway.requests.length, 1);
    assert.deepEqual(gateway.requests[0], {
      profile: "DRIVING",
      points: [origin, point],
    });
    const play = await eventService.create(
      creator.id,
      eventCreateSchema.parse({
        type: "PLAY",
        communityId: community.id,
        placeId: place.id,
        title: "Private game",
        startsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        play: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
      }),
    );
    assert.deepEqual(
      (await eventService.getDirectionsVenue(creator.id, play.id))?.coordinates,
      point,
    );
    await assert.rejects(eventService.getDirectionsVenue(outsider.id, play.id), {
      code: "EVENT_NOT_FOUND",
    });
    await assert.rejects(
      eventService.getDrivingDirections(outsider.id, play.id, origin, new AbortController().signal),
      { code: "EVENT_NOT_FOUND" },
    );
    assert.equal(gateway.requests.length, 1, "unauthorized events never reach the routing gateway");
    await eventService.cancel(creator.id, event.id);
    await assert.rejects(eventService.getDirectionsVenue(creator.id, event.id), {
      code: "EVENT_NOT_FOUND",
    });
  } finally {
    await db.event.deleteMany({ where: { placeId: place.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.community.delete({ where: { id: community.id } });
    await db.user.deleteMany({ where: { id: { in: [creator.id, outsider.id] } } });
    await gateway.close();
  }
});
