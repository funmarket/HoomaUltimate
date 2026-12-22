import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { groupPlayBoardResponseSchema } from "@hooma/contracts/events";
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
  TELEGRAM_BOT_TOKEN: randomUUID(),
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
      password: randomUUID(),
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
    const boardItems = async (cookie: string, path: string) => {
      const response = await groupRequest(cookie, `${path}?view=board`);
      assert.equal(response.status, 200);
      return groupPlayBoardResponseSchema.parse(await response.json()).items;
    };
    const expectBoardRefusal = async (cookie: string, path: string) => {
      const response = await groupRequest(cookie, `${path}?view=board`);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const body = await response.json();
      assert.deepEqual(Object.keys(body), ["error"]);
      assert.equal(body.error.code, "PLAY_SHARE_MEMBER_REQUIRED");
    };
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
    assert.deepEqual(
      (await boardItems(founderCookie, groupPath)).map(({ id }) => id),
      [postedId],
    );
    await expectBoardRefusal(outsiderCookie, groupPath);
    for (const query of ["view=unknown", "view=board&view=board"]) {
      const response = await groupRequest(founderCookie, `${groupPath}?${query}`);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
    }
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
    await expectBoardRefusal(founderCookie, `shared-with/HOOMA/${athletes.id}`);
    const memberFeed = await groupRequest(outsiderCookie, athletesPath);
    assert.equal(memberFeed.status, 200);
    assert.deepEqual((await memberFeed.json()).items, []);
    assert.ok(
      !(await (await groupRequest(founderCookie, athletesPath)).json()).items.some(
        (match: { id: string }) => match.id === privatePostedId,
      ),
    );
    assert.deepEqual(await boardItems(outsiderCookie, athletesPath), []);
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
    assert.deepEqual(
      (await boardItems(outsiderCookie, athletesPath)).map(({ id }) => id),
      [athletesPostedId],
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
      assert.deepEqual(await boardItems(outsiderCookie, athletesPath), []);
    }
    await db.athletesMembership.updateMany({
      where: { athletesCommunityId: athletes.id, userId: outsider.userId },
      data: { leftAt: new Date() },
    });
    assert.equal((await groupRequest(outsiderCookie, athletesPath)).status, 403);
    await expectBoardRefusal(outsiderCookie, athletesPath);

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

    const homePlayIds = async () => {
      const response = await fetch(`${base}/api/public/v1/discovery/now?limit=50`);
      assert.equal(response.status, 200);
      const { items } = (await response.json()) as {
        items: { activityType: string; sourceId: string }[];
      };
      return items
        .filter(({ activityType }) => activityType === "PLAY_EVENT")
        .map(({ sourceId }) => sourceId);
    };
    assert.ok(
      (await homePlayIds()).includes(openEvent.id),
      "Home shows eligible Play before kickoff",
    );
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
    await db.event.update({
      where: { id: openEvent.id },
      data: { startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 60_000) },
    });
    assert.deepEqual(
      [
        (await openMatchIds(base, outsiderCookie)).includes(openEvent.id),
        (await homePlayIds()).includes(openEvent.id),
      ],
      [false, false],
      "a started Play card leaves both discovery feeds even while the game is still being played",
    );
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

    const [organizer, anotherOrganizer] = await Promise.all(
      ["discovery_privacy_founder", "discovery_privacy_outsider"].map((username) =>
        db.userPresentation.findUniqueOrThrow({ where: { username }, select: { userId: true } }),
      ),
    );
    const historyNow = Date.now();
    await db.event.updateMany({
      where: { id: { in: [openEvent.id, privateEvent.id, completedEvent.id] } },
      data: { startsAt: new Date(historyNow - 5 * 86_400_000), endsAt: null },
    });
    const historyFixtures = [
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `retention-past-${String(i).padStart(2, "0")}`,
        createdByUserId: organizer.userId,
        startsAt: new Date(historyNow - Math.floor(i / 3) * 86_400_000 - 300_000),
        ...(i === 2 && { endsAt: new Date(historyNow + 60_000) }),
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `retention-future-${i}`,
        createdByUserId: organizer.userId,
        startsAt: new Date(historyNow + (i + 4) * 3_600_000),
      })),
      {
        id: "retention-somebody-elses-game",
        createdByUserId: anotherOrganizer.userId,
        startsAt: new Date(historyNow - 60_000),
      },
    ];
    await db.event.createMany({
      data: historyFixtures.map((game) => ({
        ...game,
        communityId: community.id,
        type: "PLAY",
        status: "PUBLISHED",
        title: game.id,
        timezone: "Africa/Tunis",
      })),
    });
    const expected = [
      ...historyFixtures.slice(0, 3).reverse(),
      ...historyFixtures.slice(3, 6).reverse(),
      ...historyFixtures.slice(6, 9).reverse(),
      historyFixtures[11],
    ].map(({ id }) => id);
    assert.deepEqual(await replayHistory(founderCookie), expected);
    const mineItems: { id: string; startsAt: string }[] = [];
    let cursor: string | null = null;
    do {
      const params = new URLSearchParams({ view: "mine", limit: "4" });
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`${base}/api/v1/play/managed-events?${params}`, {
        headers: { cookie: founderCookie },
      });
      assert.equal(response.status, 200);
      const page = (await response.json()) as {
        items: typeof mineItems;
        nextCursor: string | null;
      };
      mineItems.push(...page.items);
      cursor = page.nextCursor;
      assert.ok(mineItems.length <= 20, "pagination must terminate");
    } while (cursor);
    assert.deepEqual(
      mineItems.filter(({ startsAt }) => Date.parse(startsAt) < historyNow).map(({ id }) => id),
      expected,
    );
    for (const { id } of historyFixtures.slice(12, 15)) {
      assert.ok(mineItems.some((match) => match.id === id));
    }
    assert.equal(await db.event.count({ where: { id: { startsWith: "retention-" } } }), 16);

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
