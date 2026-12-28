import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Play integration tests");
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
  await db.eventPlayerInvite.deleteMany();
  await db.eventChatMessage.deleteMany();
  await db.eventChatRoom.deleteMany();
  await db.eventCheckIn.deleteMany();
  await db.formationSlot.deleteMany();
  await db.formation.deleteMany();
  await db.eventRsvp.deleteMany();
  await db.playEventDetails.deleteMany();
  await db.event.deleteMany();
  await db.teamGame.deleteMany();
  await db.teamChallengeMessage.deleteMany();
  await db.teamChallenge.deleteMany();
  await db.teamLineupSlot.deleteMany();
  await db.teamLineup.deleteMany();
  await db.teamCapabilityGrant.deleteMany();
  await db.teamResponsibilityAssignment.deleteMany();
  await db.teamPlayerOffer.deleteMany();
  await db.teamPlayer.deleteMany();
  await db.team.deleteMany();
  await db.communityJoinRequest.deleteMany();
  await db.communityMembership.deleteMany();
  await db.community.deleteMany();
  await db.placeImage.deleteMany();
  await db.placeOwnership.deleteMany();
  await db.place.deleteMany();
  await db.webSession.deleteMany();
  await db.webCredential.deleteMany();
  await db.telegramIdentity.deleteMany();
  await db.platformRoleAssignment.deleteMany();
  await db.auditLog.deleteMany();
  await db.userPresentation.deleteMany();
  await db.userSanction.deleteMany();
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

function memberHeaders(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

test("Open Matches are account-only and independent from Community privacy", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "open_match_founder");
    const viewer = await register(base, "open_match_viewer");
    const manager = await register(base, "open_match_manager");
    const invitee = await register(base, "private_match_invitee");
    const outsider = await register(base, "private_match_outsider");

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ name: "Private Medina Club" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };
    await db.community.update({
      where: { id: community.id },
      data: { visibility: "PRIVATE" },
    });
    await db.communityMembership.create({
      data: { communityId: community.id, userId: manager.userId, role: "COACH" },
    });

    const publicCommunityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ name: "Public Medina Club" }),
    });
    assert.equal(publicCommunityResponse.status, 201);
    const publicCommunity = (await publicCommunityResponse.json()) as { id: string };
    const approvedPlace = await db.place.create({
      data: {
        slug: `open-match-watch-place-${Date.now().toString(36)}`,
        name: "Open Match Watch Place",
        address: "20 Avenue Habib Bourguiba",
        moderationStatus: "APPROVED",
        suggestedByUserId: founder.userId,
      },
    });

    const startsAt = new Date(Date.now() + 60 * 60_000).toISOString();
    const createResponse = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        communityId: community.id,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Need players tonight",
        startsAt,
        timezone: "Africa/Tunis",
        capacity: 10,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        play: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
        },
      }),
    });
    assert.equal(createResponse.status, 201);
    const event = (await createResponse.json()) as {
      id: string;
      playDetails: { visibility: string };
    };
    assert.equal(event.playDetails.visibility, "OPEN");

    const persisted = await db.playEventDetails.findUniqueOrThrow({
      where: { eventId: event.id },
    });
    assert.equal(persisted.visibility, "OPEN");

    const publicCommunityEventResponse = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        communityId: publicCommunity.id,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Public community pickup",
        startsAt: new Date(Date.now() + 90 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        capacity: 10,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        play: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
          visibility: "OPEN",
        },
      }),
    });
    assert.equal(publicCommunityEventResponse.status, 201);
    const publicCommunityEvent = (await publicCommunityEventResponse.json()) as { id: string };

    const watchEventResponse = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        communityId: null,
        placeId: approvedPlace.id,
        type: "WATCH",
        title: "Public derby watch",
        startsAt: new Date(Date.now() + 120 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        capacity: 20,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        watch: {
          kind: "MATCH",
          teamOneName: "Club A",
          teamTwoName: "Club B",
        },
      }),
    });
    assert.equal(watchEventResponse.status, 201);
    const watchEvent = (await watchEventResponse.json()) as { id: string };

    const publicWatchDetail = await fetch(`${base}/api/public/v1/events/${watchEvent.id}`);
    assert.equal(publicWatchDetail.status, 200);
    assert.equal(((await publicWatchDetail.json()) as { type: string }).type, "WATCH");

    const publicCommunityOpenMatches = await fetch(`${base}/api/v1/play/open-matches?limit=50`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(publicCommunityOpenMatches.status, 200);
    const publicCommunityOpenPage = (await publicCommunityOpenMatches.json()) as {
      items: { id: string; communityId: string | null; playDetails: { visibility: string } }[];
    };
    assert.ok(publicCommunityOpenPage.items.some((row) => row.id === publicCommunityEvent.id));

    const publicPlay = await fetch(`${base}/api/public/v1/events?type=PLAY&limit=50`);
    assert.equal(publicPlay.status, 200);
    const publicPage = (await publicPlay.json()) as { items: unknown[] };
    assert.equal(publicPage.items.length, 0);

    const anonymousOpenMatches = await fetch(`${base}/api/v1/play/open-matches?limit=50`);
    assert.equal(anonymousOpenMatches.status, 401);

    const anonymousDetail = await fetch(`${base}/api/public/v1/events/${event.id}`);
    assert.equal(anonymousDetail.status, 404);

    const openMatches = await fetch(`${base}/api/v1/play/open-matches?limit=50`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(openMatches.status, 200);
    const openPage = (await openMatches.json()) as {
      items: { id: string; communityId: string | null; playDetails: { visibility: string } }[];
    };
    const visible = openPage.items.find((row) => row.id === event.id);
    assert.ok(visible);
    assert.equal(visible.communityId, community.id);
    assert.equal(visible.playDetails.visibility, "OPEN");

    const firstOpenPageResponse = await fetch(`${base}/api/v1/play/open-matches?limit=1`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(firstOpenPageResponse.status, 200);
    const firstOpenPage = (await firstOpenPageResponse.json()) as {
      items: { id: string }[];
      nextCursor: string | null;
    };
    assert.equal(firstOpenPage.items.length, 1);
    assert.ok(firstOpenPage.nextCursor);
    const secondOpenPageResponse = await fetch(
      `${base}/api/v1/play/open-matches?limit=1&cursor=${firstOpenPage.nextCursor}`,
      { headers: { cookie: viewer.cookie } },
    );
    assert.equal(secondOpenPageResponse.status, 200);
    const secondOpenPage = (await secondOpenPageResponse.json()) as { items: { id: string }[] };
    assert.equal(secondOpenPage.items.length, 1);
    assert.notEqual(secondOpenPage.items[0]?.id, firstOpenPage.items[0]?.id);

    const authenticatedPublicDetail = await fetch(`${base}/api/public/v1/events/${event.id}`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(authenticatedPublicDetail.status, 404);

    const viewerDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(viewerDetail.status, 200);

    const join = await fetch(`${base}/api/v1/events/${event.id}/join`, {
      method: "POST",
      headers: memberHeaders(viewer.cookie),
    });
    assert.equal(join.status, 200);

    const makePrivate = await fetch(`${base}/api/v1/events/${event.id}`, {
      method: "PATCH",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ play: { visibility: "PRIVATE" } }),
    });
    assert.equal(makePrivate.status, 200);
    const privateEvent = (await makePrivate.json()) as {
      playDetails: { visibility: string };
    };
    assert.equal(privateEvent.playDetails.visibility, "PRIVATE");

    const privateOpenMatches = await fetch(`${base}/api/v1/play/open-matches?limit=50`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(privateOpenMatches.status, 200);
    const privatePage = (await privateOpenMatches.json()) as { items: { id: string }[] };
    assert.equal(
      privatePage.items.some((row) => row.id === event.id),
      false,
    );

    const outsiderDetail = await fetch(`${base}/api/public/v1/events/${event.id}`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(outsiderDetail.status, 404);

    const outsiderPlayDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(outsiderPlayDetail.status, 404);

    const outsiderJoin = await fetch(`${base}/api/v1/events/${event.id}/join`, {
      method: "POST",
      headers: memberHeaders(outsider.cookie),
    });
    assert.equal(outsiderJoin.status, 404);

    const participantPublicDetail = await fetch(`${base}/api/public/v1/events/${event.id}`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(participantPublicDetail.status, 404);

    const participantPlayDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(participantPlayDetail.status, 200);

    const cancelRsvp = await fetch(`${base}/api/v1/events/${event.id}/rsvp`, {
      method: "DELETE",
      headers: memberHeaders(viewer.cookie),
    });
    assert.equal(cancelRsvp.status, 200);

    const formerParticipantDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(formerParticipantDetail.status, 404);

    const managerDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: manager.cookie },
    });
    assert.equal(managerDetail.status, 200);

    const inviteeListingResponse = await fetch(`${base}/api/v1/play/player-listing`, {
      method: "PUT",
      headers: memberHeaders(invitee.cookie),
      body: JSON.stringify({ lookingFor: "GAME" }),
    });
    assert.equal(inviteeListingResponse.status, 200);
    const inviteeListing = (await inviteeListingResponse.json()) as { id: string };
    const inviteResponse = await fetch(
      `${base}/api/v1/play/player-listings/${inviteeListing.id}/event-invite`,
      {
        method: "POST",
        headers: memberHeaders(founder.cookie),
        body: JSON.stringify({ eventId: event.id }),
      },
    );
    assert.equal(inviteResponse.status, 201);
    const inviteeDetail = await fetch(`${base}/api/v1/play/matches/${event.id}`, {
      headers: { cookie: invitee.cookie },
    });
    assert.equal(inviteeDetail.status, 200);

    const membersUrl = `${base}/api/v1/communities/${community.id}/members`;
    const communityMembers = await fetch(membersUrl, {
      headers: { cookie: viewer.cookie },
    });
    assert.equal(communityMembers.status, 403);

    const makeOpen = await fetch(`${base}/api/v1/events/${event.id}`, {
      method: "PATCH",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ play: { visibility: "OPEN" } }),
    });
    assert.equal(makeOpen.status, 200);
    const reopenedEvent = (await makeOpen.json()) as { playDetails: { visibility: string } };
    assert.equal(reopenedEvent.playDetails.visibility, "OPEN");

    const reopenedOpenMatches = await fetch(`${base}/api/v1/play/open-matches?limit=50`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(reopenedOpenMatches.status, 200);
    const reopenedPage = (await reopenedOpenMatches.json()) as { items: { id: string }[] };
    assert.ok(reopenedPage.items.some((row) => row.id === event.id));
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("Open Matches filter by size, HOOMA and time, with an opt-in organiser and a calendar", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const get = async (path: string) => {
    const response = await fetch(`${base}/api/public/v1/play/${path}`);
    return { status: response.status, body: (await response.json()) as any };
  };

  try {
    const founder = await register(base, "open_filter_founder");
    const post = async (path: string, body: unknown) => {
      const response = await fetch(`${base}/api/v1/${path}`, {
        method: "POST",
        headers: memberHeaders(founder.cookie),
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 201);
      return (await response.json()) as { id: string };
    };
    const hooma = await post("communities", { name: "Filter Club" });
    const hour = 60 * 60_000;
    const game = (title: string, hours: number, format: string, extra: object = {}) =>
      post("events", {
        communityId: null,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title,
        startsAt: new Date(Date.now() + hours * hour).toISOString(),
        timezone: "Africa/Tunis",
        capacity: 10,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        venueName: "Court",
        play: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format,
          visibility: "OPEN",
        },
        ...extra,
      });
    const five = await game("Five", 2, "FIVE_V_FIVE", { communityId: hooma.id });
    const seven = await game("Seven", 30, "SEVEN_V_SEVEN");
    const hidden = await game("Hidden", 3, "FIVE_V_FIVE");
    await db.playEventDetails.update({
      where: { eventId: hidden.id },
      data: { visibility: "PRIVATE" },
    });
    const cancelled = await game("Cancelled", 4, "FIVE_V_FIVE");
    await db.event.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });
    const full = await game("Full", 5, "FIVE_V_FIVE", { capacity: 1 });
    await db.eventRsvp.deleteMany({ where: { eventId: full.id } });
    await db.eventRsvp.create({
      data: { eventId: full.id, userId: founder.userId, status: "CONFIRMED" },
    });

    const titles = (body: any) => body.items.map((item: any) => item.title);
    for (const available of ["", "&available=1"]) {
      const only = await get(`open-matches?format=SEVEN_V_SEVEN${available}`);
      assert.deepEqual(titles(only.body), ["Seven"]);
      const club = await get(`open-matches?community=${hooma.id}${available}`);
      assert.deepEqual(titles(club.body), ["Five"]);
      const window = await get(
        `open-matches?from=${new Date(Date.now() + 29 * hour).toISOString()}&to=${new Date(Date.now() + 31 * hour).toISOString()}${available}`,
      );
      assert.deepEqual(titles(window.body), ["Seven"]);
      const past = await get(
        `open-matches?from=2000-01-01T00:00:00.000Z&to=${new Date(Date.now() - hour).toISOString()}${available}`,
      );
      assert.deepEqual(titles(past.body), []);
    }

    const plain = await get("open-matches?available=1");
    assert.deepEqual(titles(plain.body), ["Five", "Seven"]);
    assert.ok(plain.body.items.every((item: any) => !("organiser" in item)));
    const named = await get("open-matches?available=1&organiser=1");
    assert.deepEqual(named.body.items[0].organiser, {
      username: "open_filter_founder",
      displayName: "open_filter_founder",
      photoUrl: null,
    });

    const first = await get("open-matches?format=FIVE_V_FIVE&limit=1");
    const second = await get(
      `open-matches?format=FIVE_V_FIVE&limit=1&cursor=${first.body.nextCursor}`,
    );
    assert.deepEqual([...titles(first.body), ...titles(second.body)], ["Five", "Full"]);
    assert.equal((await get("open-matches?format=NOPE")).status, 400);
    assert.equal((await get("open-matches?from=yesterday")).status, 400);

    const calendar = await get("open-matches/calendar?available=1");
    assert.equal(calendar.status, 200);
    assert.equal(calendar.body.truncated, false);
    assert.deepEqual(
      calendar.body.items.map((item: any) => [item.format, item.community?.name ?? null]),
      [
        ["FIVE_V_FIVE", "Filter Club"],
        ["SEVEN_V_SEVEN", null],
      ],
    );
    assert.deepEqual(Object.keys(calendar.body.items[0]).sort(), [
      "community",
      "format",
      "startsAt",
    ]);
    assert.equal((await get("open-matches/calendar")).body.items.length, 3);
    const member = await fetch(`${base}/api/v1/play/open-matches/calendar?available=1`, {
      headers: { cookie: founder.cookie },
    });
    assert.equal(member.status, 200);
    assert.ok(five.id && seven.id);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});
