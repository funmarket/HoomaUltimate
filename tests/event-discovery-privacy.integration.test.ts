import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for discovery privacy integration tests");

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
  await db.playPlayerListing.deleteMany();
  await db.athletesMembership.deleteMany();
  await db.athletesCommunity.deleteMany();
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
  return cookie;
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

async function createPlayEvent(
  base: string,
  cookie: string,
  communityId: string,
  title: string,
  visibility: "OPEN" | "PRIVATE",
) {
  const response = await fetch(`${base}/api/v1/events`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      communityId,
      type: "PLAY",
      title,
      startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      timezone: "Africa/Tunis",
      entryFeeMinor: 0,
      play: {
        pitchType: "FIVE_A_SIDE",
        skillLevel: "MIXED",
        format: "FIVE_V_FIVE",
        visibility,
      },
    }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function openMatchIds(base: string, cookie: string) {
  const response = await fetch(`${base}/api/v1/play/open-matches?limit=100`, {
    headers: { cookie },
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { items: { id: string }[] };
  return body.items.map((item) => item.id);
}

test("Play discovery preserves Event privacy and Event-free listings", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founderCookie = await register(base, "discovery_privacy_founder");
    const outsiderCookie = await register(base, "discovery_privacy_outsider");

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(founderCookie),
      body: JSON.stringify({ name: "Discovery Privacy" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    const localFixture = {
      type: "PLAY",
      venueName: "Municipal pitch",
      address: "1 Stadium Road, Tunis",
      startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      timezone: "Africa/Tunis",
      play: {
        pitchSurface: "SYNTHETIC_TURF",
        venueCountryCode: "TN",
        format: "FIVE_V_FIVE",
        reconfirmationEnabled: true,
        pitchContribution: { kind: "PAID", amountMinor: 3500, currency: "TND" },
      },
    };
    const createLocal = (body: Record<string, unknown>) =>
      fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(outsiderCookie),
        body: JSON.stringify(body),
      });
    const createdLocal = await createLocal(localFixture);
    assert.equal(createdLocal.status, 201);
    const savedLocal = await createdLocal.json();
    assert.equal(savedLocal.communityId, null);
    assert.equal(savedLocal.title, "5 v 5");
    assert.equal(savedLocal.address, localFixture.address);
    assert.equal(savedLocal.playDetails.reconfirmationEnabled, true);
    assert.equal(savedLocal.playDetails.pitchSurface, "SYNTHETIC_TURF");
    assert.equal(savedLocal.playDetails.pitchType, "OTHER");
    assert.equal(savedLocal.playDetails.venueCountryCode, "TN");
    assert.deepEqual(savedLocal.playDetails.pitchContribution, localFixture.play.pitchContribution);
    assert.equal((await createLocal({ ...localFixture, address: "" })).status, 400);
    assert.equal((await createLocal({ ...localFixture, entryFeeMinor: 500 })).status, 409);

    const frequencyTitle = "Display-only match frequency";
    const displayOnly = {
      ...localFixture,
      title: frequencyTitle,
      play: { ...localFixture.play, displayFrequency: "MONTHLY" },
    };
    const frequencyResponse = await createLocal(displayOnly);
    assert.equal(frequencyResponse.status, 201);
    const frequencyEvent = await frequencyResponse.json();
    assert.equal(frequencyEvent.playDetails.displayFrequency, "MONTHLY");
    const frequencyRead = await fetch(`${base}/api/v1/play/matches/${frequencyEvent.id}`, {
      headers: { cookie: outsiderCookie },
    });
    assert.equal(frequencyRead.status, 200);
    assert.equal((await frequencyRead.json()).playDetails.displayFrequency, "MONTHLY");
    assert.equal(await db.event.count({ where: { title: frequencyTitle } }), 1);
    assert.equal((await createLocal({ ...displayOnly, repeatWeeks: 1 })).status, 400);
    assert.equal(await db.event.count({ where: { title: frequencyTitle } }), 1);

    assert.equal((await createLocal({ ...localFixture, communityId: community.id })).status, 403);

    const groupRequest = async (cookie: string, path: string) =>
      fetch(`${base}/api/v1/events/${path}`, { headers: { cookie } });
    const destinations = await groupRequest(founderCookie, "share-targets");
    assert.equal(destinations.status, 200);
    assert.ok(
      (await destinations.json()).items.some(
        (target: { id: string; kind: string }) =>
          target.id === community.id && target.kind === "HOOMA",
      ),
    );
    const audience = { kind: "HOOMA", targetId: community.id };
    assert.equal(
      (await createLocal({ ...localFixture, play: { ...localFixture.play, audience } })).status,
      403,
    );
    const posted = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: headers(founderCookie),
      body: JSON.stringify({
        ...localFixture,
        title: "Posted to the HOOMA",
        play: { ...localFixture.play, audience },
      }),
    });
    assert.equal(posted.status, 201);
    const { id: postedId } = await posted.json();
    const groupPath = `shared-with/HOOMA/${community.id}`;
    const feed = await groupRequest(founderCookie, groupPath);
    assert.equal(feed.status, 200);
    assert.ok((await feed.json()).items.some((match: { id: string }) => match.id === postedId));
    assert.equal((await groupRequest(outsiderCookie, groupPath)).status, 403);
    const eventReadback = await fetch(`${base}/api/v1/play/matches/${postedId}`, {
      headers: { cookie: outsiderCookie },
    });
    assert.equal(eventReadback.status, 200);
    assert.equal("shareHoomaId" in (await eventReadback.json()).playDetails, false);

    const founder = await db.userPresentation.findUniqueOrThrow({
      where: { username: "discovery_privacy_founder" },
      select: { userId: true },
    });
    const outsider = await db.userPresentation.findUniqueOrThrow({
      where: { username: "discovery_privacy_outsider" },
      select: { userId: true },
    });
    const athletes = await db.athletesCommunity.create({
      data: {
        slug: "qa-play-share-athletes",
        name: "QA Football Athletes",
        sport: "FOOTBALL",
        createdByUserId: founder.userId,
        memberships: {
          create: [
            { userId: founder.userId, role: "FOUNDER" },
            { userId: outsider.userId, role: "MEMBER" },
          ],
        },
      },
    });
    const athletesAudience = { kind: "ATHLETES", targetId: athletes.id };
    const createAsFounder = (play: Record<string, unknown>, title: string) =>
      fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(founderCookie),
        body: JSON.stringify({ ...localFixture, title, play: { ...localFixture.play, ...play } }),
      });
    for (const group of [audience, athletesAudience]) {
      const title = `Rejected private ${group.kind} share`;
      const refused = await createAsFounder({ visibility: "PRIVATE", audience: group }, title);
      assert.equal(refused.status, 400);
      assert.equal(await db.event.count({ where: { title } }), 0);
    }
    const privatePost = await createAsFounder(
      { visibility: "PRIVATE" },
      "Invite-only Athletes match",
    );
    assert.equal(privatePost.status, 201);
    const { id: privatePostedId } = await privatePost.json();
    const athletesPath = `shared-with/ATHLETES/${athletes.id}`;
    const memberFeed = await groupRequest(outsiderCookie, athletesPath);
    assert.equal(memberFeed.status, 200);
    assert.deepEqual((await memberFeed.json()).items, []);
    assert.ok(
      !(await (await groupRequest(founderCookie, athletesPath)).json()).items.some(
        (match: { id: string }) => match.id === privatePostedId,
      ),
    );
    const athletesPost = await createAsFounder(
      { audience: athletesAudience },
      "Public Athletes match",
    );
    assert.equal(athletesPost.status, 201);
    const { id: athletesPostedId } = await athletesPost.json();
    assert.ok(
      (await (await groupRequest(outsiderCookie, athletesPath)).json()).items.some(
        (match: { id: string }) => match.id === athletesPostedId,
      ),
    );
    for (const visibility of ["PRIVATE", "OPEN"]) {
      const edited = await fetch(`${base}/api/v1/events/${athletesPostedId}`, {
        method: "PATCH",
        headers: headers(founderCookie),
        body: JSON.stringify({ play: { visibility } }),
      });
      assert.equal(edited.status, 200);
      assert.ok(
        !(await (await groupRequest(founderCookie, athletesPath)).json()).items.some(
          (match: { id: string }) => match.id === athletesPostedId,
        ),
      );
    }
    await db.athletesMembership.updateMany({
      where: { athletesCommunityId: athletes.id, userId: outsider.userId },
      data: { leftAt: new Date() },
    });
    assert.equal((await groupRequest(outsiderCookie, athletesPath)).status, 403);

    const openEvent = await createPlayEvent(
      base,
      founderCookie,
      community.id,
      "Visible open game",
      "OPEN",
    );
    const privateEvent = await createPlayEvent(
      base,
      founderCookie,
      community.id,
      "Hidden private game",
      "PRIVATE",
    );
    const cancelledEvent = await createPlayEvent(
      base,
      founderCookie,
      community.id,
      "Cancelled game",
      "OPEN",
    );
    const completedEvent = await createPlayEvent(
      base,
      founderCookie,
      community.id,
      "Completed game",
      "OPEN",
    );

    const cancelResponse = await fetch(`${base}/api/v1/events/${cancelledEvent.id}/cancel`, {
      method: "POST",
      headers: headers(founderCookie),
    });
    assert.equal(cancelResponse.status, 200);

    const completeResponse = await fetch(`${base}/api/v1/events/${completedEvent.id}/complete`, {
      method: "POST",
      headers: headers(founderCookie),
    });
    assert.equal(completeResponse.status, 200);

    const visibleIds = await openMatchIds(base, outsiderCookie);
    assert.ok(visibleIds.includes(openEvent.id));
    assert.equal(visibleIds.includes(privateEvent.id), false);
    assert.equal(visibleIds.includes(cancelledEvent.id), false);
    assert.equal(visibleIds.includes(completedEvent.id), false);

    const privateDetail = await fetch(`${base}/api/v1/play/matches/${privateEvent.id}`, {
      headers: { cookie: outsiderCookie },
    });
    assert.equal(privateDetail.status, 404);

    await db.event.updateMany({
      where: { id: { in: [openEvent.id, privateEvent.id, cancelledEvent.id, completedEvent.id] } },
      data: { startsAt: new Date(Date.now() - 60 * 60_000) },
    });
    const replayHistory = async (cookie: string) => {
      const response = await fetch(`${base}/api/v1/play/managed-events?view=play-again`, {
        headers: { cookie },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return ((await response.json()) as { id: string }[]).map(({ id }) => id);
    };
    const replayIds = await replayHistory(founderCookie);
    assert.ok(replayIds.includes(openEvent.id));
    assert.ok(replayIds.includes(completedEvent.id));
    assert.ok(replayIds.includes(privateEvent.id));
    assert.equal(replayIds.includes(cancelledEvent.id), false);
    assert.equal((await replayHistory(outsiderCookie)).includes(privateEvent.id), false);
    const managedPrivate = `${base}/api/v1/events/${privateEvent.id}/manage`;
    assert.equal((await fetch(managedPrivate, { headers: { cookie: founderCookie } })).status, 200);
    assert.equal(
      (await fetch(managedPrivate, { headers: { cookie: outsiderCookie } })).status,
      403,
    );

    const organizerProfile = await fetch(
      `${base}/api/public/v1/profiles/discovery_privacy_founder`,
    );
    assert.equal(organizerProfile.status, 200);
    assert.equal((await organizerProfile.json()).playGamesOrganized, 2);
    const outsiderProfile = await fetch(
      `${base}/api/public/v1/profiles/discovery_privacy_outsider`,
    );
    assert.equal(outsiderProfile.status, 200);
    assert.equal((await outsiderProfile.json()).playGamesOrganized, 0);

    for (const [eventId, cookie] of [
      [openEvent.id, outsiderCookie],
      [privateEvent.id, founderCookie],
    ] as const) {
      const detail = await fetch(`${base}/api/v1/play/matches/${eventId}`, {
        headers: { cookie },
      });
      assert.equal(detail.status, 200);
      const body = (await detail.json()) as Record<string, unknown>;
      assert.deepEqual(body.creator, {
        username: "discovery_privacy_founder",
        displayName: "discovery_privacy_founder",
        photoUrl: null,
        playGamesOrganized: 2,
      });
      assert.equal("createdByUserId" in body, false);
    }
    const publicDetail = await fetch(`${base}/api/public/v1/events/${openEvent.id}`);
    assert.equal(publicDetail.status, 404);
    const list = await fetch(`${base}/api/v1/play/open-matches?limit=100`, {
      headers: { cookie: outsiderCookie },
    });
    const { items } = (await list.json()) as { items: Record<string, unknown>[] };
    assert.equal(
      items.some((match) => "creator" in match),
      false,
    );

    const missingDetail = await fetch(`${base}/api/v1/play/matches/event-does-not-exist`, {
      headers: { cookie: outsiderCookie },
    });
    assert.equal(missingDetail.status, 404);

    const listingResponse = await fetch(`${base}/api/v1/play/player-listing`, {
      method: "PUT",
      headers: headers(outsiderCookie),
      body: JSON.stringify({ lookingFor: "GAME" }),
    });
    assert.equal(listingResponse.status, 200);
    const listing = (await listingResponse.json()) as { id: string };

    const publicListings = await fetch(`${base}/api/public/v1/play/player-listings`);
    assert.equal(publicListings.status, 200);
    const listingPage = (await publicListings.json()) as {
      items: Array<Record<string, unknown> & { id: string }>;
    };
    const discoveredListing = listingPage.items.find((item) => item.id === listing.id);
    assert.ok(discoveredListing);
    assert.equal("eventId" in discoveredListing, false);
    assert.deepEqual(Object.keys(discoveredListing).sort(), [
      "attendance",
      "id",
      "lookingFor",
      "lookingForGame",
      "lookingForTeam",
      "pitchYellowCard",
      "presentation",
      "updatedAt",
    ]);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await resetDatabase();
  }
});

test("Play match detail shows only confirmed or attended players to authorized signed-in viewers", async () => {
  await resetDatabase();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const host = await register(base, "roster_host");
    const viewer = await register(base, "roster_viewer");
    const first = await register(base, "roster_first");
    const second = await register(base, "roster_second");
    const community = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(host),
      body: JSON.stringify({ name: "Roster test community" }),
    });
    assert.equal(community.status, 201);
    const communityId = (await community.json()).id as string;
    const open = await createPlayEvent(base, host, communityId, "Roster waitlist", "OPEN");
    await db.event.update({
      where: { id: open.id },
      data: { capacity: 1, waitlistEnabled: true },
    });

    const matchDetail = (id: string, cookie?: string) =>
      fetch(`${base}/api/v1/play/matches/${id}`, { headers: cookie ? headers(cookie) : {} });
    async function available(id: string, cookie: string) {
      const response = await matchDetail(id, cookie);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return (await response.json()).availablePlayers;
    }
    const rsvp = (action: "join" | "rsvp", cookie: string) =>
      fetch(`${base}/api/v1/events/${open.id}/${action}`, {
        method: action === "join" ? "POST" : "DELETE",
        headers: headers(cookie),
      });

    assert.equal((await matchDetail(open.id)).status, 401);
    assert.deepEqual(await available(open.id, viewer), []);
    assert.equal((await (await rsvp("join", first)).json()).status, "CONFIRMED");
    assert.equal((await (await rsvp("join", second)).json()).status, "WAITLISTED");
    assert.deepEqual(await available(open.id, viewer), [
      { username: "roster_first", displayName: "roster_first" },
    ]);
    const formation = await fetch(`${base}/api/v1/events/${open.id}/formation-roster`, {
      headers: headers(viewer),
    });
    assert.equal(formation.status, 403);

    assert.ok((await rsvp("rsvp", first)).ok);
    assert.deepEqual(await available(open.id, viewer), [
      { username: "roster_second", displayName: "roster_second" },
    ]);
    const secondId = await db.userPresentation.findUniqueOrThrow({
      where: { username: "roster_second" },
      select: { userId: true },
    });
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId: open.id, userId: secondId.userId } },
      data: { status: "ATTENDED" },
    });
    assert.deepEqual(await available(open.id, viewer), [
      { username: "roster_second", displayName: "roster_second" },
    ]);

    const privateMatch = await createPlayEvent(
      base,
      host,
      communityId,
      "Private roster",
      "PRIVATE",
    );
    await db.eventRsvp.create({
      data: { eventId: privateMatch.id, userId: secondId.userId, status: "CONFIRMED" },
    });
    assert.equal((await matchDetail(privateMatch.id, viewer)).status, 404);
    assert.deepEqual(await available(privateMatch.id, second), [
      { username: "roster_second", displayName: "roster_second" },
    ]);

    const feed = await fetch(`${base}/api/v1/play/open-matches`, { headers: headers(viewer) });
    const { items } = (await feed.json()) as { items: Record<string, unknown>[] };
    assert.equal(
      items.some((match) => "availablePlayers" in match),
      false,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("game-page community sharing is organizer-only, private-safe and never overwrites a placement", async () => {
  await resetDatabase();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const host = await register(base, "share_host");
    const player = await register(base, "share_player");
    const spectator = await register(base, "share_spectator");
    const hostIdentity = await db.userPresentation.findUniqueOrThrow({
      where: { username: "share_host" },
    });
    const playerIdentity = await db.userPresentation.findUniqueOrThrow({
      where: { username: "share_player" },
    });
    const hooma = await db.community.create({
      data: {
        slug: "game-page-share-hooma",
        name: "Shared HOOMA",
        createdByUserId: hostIdentity.userId,
        memberships: {
          create: [
            { userId: hostIdentity.userId, role: "FOUNDER" },
            { userId: playerIdentity.userId, role: "MEMBER" },
          ],
        },
      },
    });
    const athletes = await db.athletesCommunity.create({
      data: {
        slug: "game-page-share-athletes",
        name: "Shared Athletes",
        sport: "FOOTBALL",
        createdByUserId: hostIdentity.userId,
        memberships: { create: { userId: hostIdentity.userId, role: "FOUNDER" } },
      },
    });
    const hoomaTarget = { kind: "HOOMA", targetId: hooma.id };
    const athletesTarget = { kind: "ATHLETES", targetId: athletes.id };
    const open = await createPlayEvent(base, host, hooma.id, "Post and share", "OPEN");
    const privateGame = await createPlayEvent(base, host, hooma.id, "Never share", "PRIVATE");
    const place = (id: string, destination: unknown, cookie?: string) =>
      fetch(`${base}/api/v1/events/${id}/community-share`, {
        method: "POST",
        headers: cookie ? headers(cookie) : { "content-type": "application/json" },
        body: JSON.stringify(destination),
      });
    const feed = async (kind: string, targetId: string, cookie: string) => {
      const response = await fetch(`${base}/api/v1/events/shared-with/${kind}/${targetId}`, {
        headers: headers(cookie),
      });
      return response;
    };
    const joined = await fetch(`${base}/api/v1/events/${open.id}/join`, {
      method: "POST",
      headers: headers(player),
    });
    assert.equal((await joined.json()).status, "CONFIRMED");
    assert.equal((await place(open.id, hoomaTarget)).status, 401);
    assert.equal((await place(open.id, hoomaTarget, player)).status, 403);
    assert.equal((await place(open.id, { kind: "EVERYONE" }, host)).status, 400);
    assert.equal((await place(privateGame.id, hoomaTarget, host)).status, 409);

    const linked = await fetch(`${base}/api/v1/events/${open.id}/shares`, {
      method: "POST",
      headers: headers(player),
    });
    assert.ok(linked.ok, await linked.text());

    assert.equal((await place(open.id, hoomaTarget, host)).status, 204);
    assert.equal((await place(open.id, hoomaTarget, host)).status, 204);
    const conflict = await place(open.id, athletesTarget, host);
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, "PLAY_SHARE_ALREADY_PLACED");
    const membersView = await feed("HOOMA", hooma.id, player);
    assert.equal(membersView.status, 200);
    assert.deepEqual(
      (await membersView.json()).items.map(({ id }: { id: string }) => id),
      [open.id],
    );
    assert.equal((await feed("HOOMA", hooma.id, spectator)).status, 403);
    assert.deepEqual((await (await feed("ATHLETES", athletes.id, host)).json()).items, []);

    const unplaced = await createPlayEvent(base, host, hooma.id, "Share to athletes", "OPEN");
    await db.athletesMembership.updateMany({
      where: { athletesCommunityId: athletes.id, userId: hostIdentity.userId },
      data: { leftAt: new Date() },
    });
    assert.equal((await place(unplaced.id, athletesTarget, host)).status, 403);
    await db.athletesMembership.updateMany({
      where: { athletesCommunityId: athletes.id, userId: hostIdentity.userId },
      data: { leftAt: null },
    });
    const racing = await Promise.all([
      place(unplaced.id, athletesTarget, host),
      place(unplaced.id, hoomaTarget, host),
    ]);
    assert.deepEqual(racing.map(({ status }) => status).sort(), [204, 409]);

    const athleteGame = await createPlayEvent(
      base,
      host,
      hooma.id,
      "Athletes feed placement",
      "OPEN",
    );
    assert.equal((await place(athleteGame.id, athletesTarget, host)).status, 204);
    assert.ok(
      (await (await feed("ATHLETES", athletes.id, host)).json()).items.some(
        ({ id }: { id: string }) => id === athleteGame.id,
      ),
    );

    const makePrivate = await fetch(`${base}/api/v1/events/${open.id}`, {
      method: "PATCH",
      headers: headers(host),
      body: JSON.stringify({ play: { visibility: "PRIVATE" } }),
    });
    assert.equal(makePrivate.status, 200);
    assert.equal((await place(open.id, hoomaTarget, host)).status, 409);
    assert.equal(
      (await db.playEventDetails.findUniqueOrThrow({ where: { eventId: open.id } })).shareHoomaId,
      null,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("Other Location pins persist for authorized directions and never enter public Play data", async () => {
  await resetDatabase();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const owner = await register(base, "pin_owner");
    const viewer = await register(base, "pin_viewer");
    const point = { latitude: 36.80362981, longitude: 10.17663833 };
    const draft = {
      type: "PLAY",
      title: "Pinned match",
      timezone: "Africa/Tunis",
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      venueName: "East entrance",
      address: "Rue du Stade, Tunis, Tunisia",
      play: { format: "FIVE_V_FIVE", pitchSurface: "NATURAL_GRASS", venuePin: point },
    };
    const create = (data: unknown) =>
      fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(owner),
        body: JSON.stringify(data),
      });
    for (const invalid of [
      { ...draft, placeId: "not-a-manual-venue" },
      { ...draft, address: "" },
      { ...draft, play: { ...draft.play, venuePin: { latitude: 91, longitude: 0 } } },
    ]) {
      assert.equal((await create(invalid)).status, 400);
    }
    assert.equal(await db.event.count(), 0);
    const created = await create(draft);
    assert.equal(created.status, 201, await created.clone().text());
    const open = await created.json();
    assert.equal(open.placeId, null);
    assert.equal(await db.place.count(), 0);
    assert.equal(await db.pitchBooking.count(), 0);
    assert.doesNotMatch(JSON.stringify(open), /venuePin|venueLatitude|venueLongitude/);
    const row = await db.playEventDetails.findUniqueOrThrow({ where: { eventId: open.id } });
    assert.equal(row.venueLatitude, point.latitude);
    assert.equal(row.venueLongitude, point.longitude);
    const route = (id: string, cookie?: string) =>
      fetch(`${base}/api/v1/events/${id}/directions`, { headers: cookie ? headers(cookie) : {} });
    assert.equal((await route(open.id)).status, 401);
    const authorized = await route(open.id, viewer);
    assert.equal(authorized.status, 200);
    assert.equal(authorized.headers.get("cache-control"), "private, no-store");
    assert.deepEqual((await authorized.json()).coordinates, point);
    const detail = await fetch(`${base}/api/v1/play/matches/${open.id}`, {
      headers: headers(viewer),
    });
    const match = await detail.json();
    assert.equal(match.hasVenuePin, true);
    assert.equal(match.venuePin, undefined);
    const feed = await fetch(`${base}/api/v1/play/open-matches`, { headers: headers(viewer) });
    assert.doesNotMatch(await feed.text(), /venuePin|hasVenuePin|venueLatitude|venueLongitude/);
    const share = await fetch(`${base}/api/v1/events/${open.id}/shares`, {
      method: "POST",
      headers: headers(owner),
    });
    assert.ok(share.ok, await share.clone().text());
    const { token } = await share.json();
    const guest = await fetch(`${base}/api/public/v1/events/shares/${token}`);
    assert.equal(guest.status, 200);
    const preview = await guest.text();
    assert.doesNotMatch(
      preview,
      /venuePin|venueLatitude|venueLongitude|36\.80362981|10\.17663833|Rue du Stade/,
    );

    const managed = await fetch(`${base}/api/v1/events/${open.id}/manage`, {
      headers: headers(owner),
    });
    assert.equal(managed.headers.get("cache-control"), "private, no-store");
    assert.deepEqual((await managed.json()).venuePin, point);

    const privateGame = await create({
      ...draft,
      title: "Private pin",
      play: { ...draft.play, visibility: "PRIVATE" },
    });
    assert.equal(privateGame.status, 201);
    const privateId = (await privateGame.json()).id;
    assert.equal((await route(privateId, viewer)).status, 404);
    assert.deepEqual((await (await route(privateId, owner)).json()).coordinates, point);

    const update = (data: unknown) =>
      fetch(`${base}/api/v1/events/${open.id}`, {
        method: "PATCH",
        headers: headers(owner),
        body: JSON.stringify(data),
      });
    assert.ok((await update({ title: "Renamed match", address: draft.address })).ok);
    assert.deepEqual((await (await route(open.id, owner)).json()).coordinates, point);
    assert.ok((await update({ address: "New address, Tunis, Tunisia" })).ok);
    assert.equal(await (await route(open.id, owner)).json(), null);
    // Emulate an older writer updating only Event.address before this API is promoted again.
    await db.event.update({ where: { id: privateId }, data: { address: "Moved, Tunis, Tunisia" } });
    assert.equal(await (await route(privateId, owner)).json(), null);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
