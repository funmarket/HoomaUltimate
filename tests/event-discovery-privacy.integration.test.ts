import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { discoveryNowResponseSchema } from "@hooma/contracts/discovery";
import { groupPlayBoardResponseSchema } from "@hooma/contracts/events";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { HOME_NOW_SOURCE_LIMIT } from "../apps/api/src/modules/discovery/application/home-now-card.js";

import { PrismaDiscoveryRepository } from "../apps/api/src/modules/discovery/infrastructure/prisma-discovery.repository.js";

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
      address: "1 Test Street, Tunis",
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

test("Play discovery preserves Event privacy and Event-free listings", async (t) => {
  await resetDatabase();
  const container = createContainer(config);
  const app = createApp(config, container);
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

    await t.test("Home selects the newest eligible Gear Up products before the cap", async () => {
      const { userId } = await db.userPresentation.findUniqueOrThrow({
        where: { username: "discovery_privacy_founder" },
        select: { userId: true },
      });
      const shopData = {
        name: "Gear Up cap fixture",
        address: "Fixture address",
        suggestedByUserId: userId,
        discoveries: { create: { kind: "GEAR_UP" as const } },
        gearUpShop: {
          create: {
            moderationStatus: "APPROVED" as const,
            offerTypes: ["GEAR" as const],
            sports: ["FOOTBALL" as const],
            categories: ["BALLS" as const],
          },
        },
      };
      const approved = await db.place.create({
        data: { ...shopData, slug: randomUUID(), moderationStatus: "APPROVED" },
      });
      const pending = await db.place.create({
        data: { ...shopData, slug: randomUUID(), moderationStatus: "PENDING" },
      });
      const now = Date.now();
      const product = {
        shopPlaceId: approved.id,
        title: "Gear Up cap fixture",
        description: "A football for the discovery fixture.",
        sports: ["FOOTBALL" as const],
        category: "BALLS" as const,
      };
      const idPrefix = randomUUID();
      const older = Array.from({ length: HOME_NOW_SOURCE_LIMIT }, (_, index) => ({
        ...product,
        id: `${idPrefix}-${String(index).padStart(2, "0")}`,
        createdAt: new Date(now - 120_000),
        featuredAt: new Date(now - 1_000 - index),
      }));
      const newest = {
        ...product,
        id: randomUUID(),
        createdAt: new Date(now - 60_000),
        featuredAt: new Date(now - 30_000),
      };
      try {
        await db.gearUpProduct.createMany({
          data: [
            ...older,
            newest,
            { ...product, createdAt: new Date(now), archivedAt: new Date(now) },
            { ...product, createdAt: new Date(now), shopPlaceId: pending.id },
          ],
        });
        const browse = await container.gearUpProductService.listPublic({
          limit: HOME_NOW_SOURCE_LIMIT,
        });
        assert.deepEqual(
          browse.items.map(({ id }) => id),
          older.map(({ id }) => id),
        );
        const next = await container.gearUpProductService.listPublic({
          limit: HOME_NOW_SOURCE_LIMIT,
          cursor: browse.nextCursor ?? undefined,
        });
        assert.deepEqual(
          next.items.map(({ id }) => id),
          [newest.id],
        );

        for (const path of ["/api/public/v1/discovery", "/api/v1/discovery"]) {
          const response = await fetch(`${base}${path}/now?limit=50&order=soonest`, {
            headers: path.includes("/public/") ? {} : headers(founderCookie),
          });
          assert.equal(response.status, 200);
          const { items } = discoveryNowResponseSchema.parse(await response.json());
          assert.deepEqual(
            items
              .filter(({ activityType }) => activityType === "GEAR_UP_PRODUCT")
              .map(({ sourceId }) => sourceId)
              .sort(),
            [newest.id, ...older.slice(0, -1).map(({ id }) => id)].sort(),
            `${path} includes the newest eligible product and breaks cutoff ties by ID`,
          );
        }
      } finally {
        await db.place.deleteMany({ where: { id: { in: [approved.id, pending.id] } } });
      }
    });

    await t.test("Home selects eligible Arena challenges before the history page cap", async () => {
      const [viewer, other] = await Promise.all(
        ["discovery_privacy_founder", "discovery_privacy_outsider"].map((username) =>
          db.userPresentation.findUniqueOrThrow({ where: { username }, select: { userId: true } }),
        ),
      );
      const outside = await db.user.create({
        data: {
          presentation: { create: { username: "home_arena_outside", displayName: "Outside" } },
        },
      });
      const now = Date.now();
      const make = (
        status: "ACCEPTED" | "CANCELLED" | "RESULT_PENDING" | "PENDING",
        age: number,
        expiresAt = new Date(now + 60_000),
      ) => ({
        id: randomUUID(),
        pairKey: randomUUID(),
        sport: "GYM_FITNESS" as const,
        ruleSet: "PUSH_UPS_60_SECONDS_V1" as const,
        challengerUserId: viewer.userId,
        challengedUserId: other.userId,
        status,
        createdAt: new Date(now - age),
        startsAt: new Date(now + 60_000),
        expiresAt,
      });
      const accepted = make("ACCEPTED", 60_000);
      const resultPending = make("RESULT_PENDING", 59_000);
      const pending = { ...make("PENDING", 58_000), challengedUserId: outside.id };
      const expiredPending = make("PENDING", 57_000, new Date(now - 30_000));
      const unrelated = { ...make("ACCEPTED", 56_000), challengerUserId: outside.id };
      const closed = Array.from({ length: 25 }, (_, i) => make("CANCELLED", 30_000 - i));
      const fixtures = [accepted, resultPending, pending, expiredPending, unrelated, ...closed];
      try {
        await db.arenaChallenge.createMany({ data: fixtures });
        const response = await fetch(`${base}/api/v1/discovery/now?limit=50`, {
          headers: headers(founderCookie),
        });
        assert.equal(response.status, 200);
        const { items } = discoveryNowResponseSchema.parse(await response.json());
        assert.deepEqual(
          items
            .filter(({ activityType }) => activityType === "ARENA_CHALLENGE")
            .map(({ sourceId }) => sourceId)
            .sort(),
          [accepted.id, pending.id, resultPending.id].sort(),
        );
        assert.equal(
          (await db.arenaChallenge.findUniqueOrThrow({ where: { id: expiredPending.id } })).status,
          "PENDING",
        );
        const history = await container.arenaChallengeService.listMine(viewer.userId);
        assert.equal(history.items.length, 25);
        assert.ok(history.items.every(({ status }) => status === "CANCELLED"));
        assert.ok(history.nextCursor);
        const next = await container.arenaChallengeService.listMine(
          viewer.userId,
          history.nextCursor,
        );
        assert.ok(next.items.some(({ id }) => id === accepted.id));
      } finally {
        await db.arenaChallenge.deleteMany({ where: { id: { in: fixtures.map(({ id }) => id) } } });
        await db.user.delete({ where: { id: outside.id } });
      }
    });

    await t.test("ended Watch events cannot use capped Home slots", async () => {
      const { userId } = await db.userPresentation.findUniqueOrThrow({
        where: { username: "discovery_privacy_founder" },
        select: { userId: true },
      });
      const venue = await db.place.create({
        data: {
          name: "Watch cap fixture",
          slug: randomUUID(),
          address: "Fixture address",
          moderationStatus: "APPROVED",
          suggestedByUserId: userId,
        },
      });
      const now = new Date();
      const watch = (starts: number, ends: number | null) => ({
        id: randomUUID(),
        type: "WATCH" as const,
        timezone: "Africa/Tunis",
        title: "Watch cap fixture",
        placeId: venue.id,
        createdByUserId: userId,
        startsAt: new Date(+now + starts),
        endsAt: ends === null ? null : new Date(+now + ends),
      });
      const upcoming = watch(60_000, 120_000);
      const running = watch(-30_000, 90_000);
      const recentNoEnd = watch(-10_000, null);
      const oldNoEnd = watch(-30 * 60_000, null);
      const ended = Array.from({ length: 9 }, (_, index) => watch(-600_000 + index, -60_000));
      try {
        await db.event.createMany({ data: [upcoming, running, recentNoEnd, oldNoEnd, ...ended] });
        // The core source reads three slots per response slot.
        const { items } = await container.discoveryService.now(now, 3, undefined, "soonest");
        assert.deepEqual(
          items.map(({ sourceId }) => sourceId).sort(),
          [upcoming.id, running.id, recentNoEnd.id].sort(),
        );
      } finally {
        await db.event.deleteMany({ where: { placeId: venue.id } });
        await db.place.delete({ where: { id: venue.id } });
      }
    });

    await t.test("ended Team games cannot fill the source cap", async () => {
      const now = new Date();
      const { userId } = await db.userPresentation.findUniqueOrThrow({
        where: { username: "discovery_privacy_founder" },
        select: { userId: true },
      });
      const [home, away] = await Promise.all(
        ["Home", "Away"].map((name) =>
          db.team.create({ data: { name, slug: randomUUID(), createdByUserId: userId } }),
        ),
      );
      const teams = { homeTeamId: home!.id, awayTeamId: away!.id };
      const challenges: string[] = [];
      const game = async (start: number, end: number | null) => {
        const challenge = await db.teamChallenge.create({
          data: {
            challengerTeamId: teams.homeTeamId,
            challengedTeamId: teams.awayTeamId,
            createdByUserId: userId,
            status: "ACCEPTED",
            format: "FIVE_V_FIVE",
          },
        });
        challenges.push(challenge.id);
        return db.teamGame.create({
          data: {
            ...teams,
            challengeId: challenge.id,
            status: "CONFIRMED",
            format: "FIVE_V_FIVE",
            scheduledAt: new Date(+now + start),
            endsAt: end === null ? null : new Date(+now + end),
          },
        });
      };
      try {
        for (let i = 0; i < 3; i++) await game(-180_000 + i, -60_000);
        const upcoming = await game(60_000, 3_600_000);
        const repository = new PrismaDiscoveryRepository(db);
        const readTeamIds = async (limit: number) =>
          (
            await repository.listCurrent({
              now,
              limit,
              justStartedSince: new Date(+now - 15 * 60_000),
              lookaheadUntil: new Date(+now + 60 * 60_000),
            })
          ).flatMap((record) => (record.kind === "TEAM_GAME" ? [record.id] : []));
        assert.deepEqual(await readTeamIds(3), [upcoming.id]);
        const active = await game(-600_000, 60_000);
        const recent = await game(-30_000, null);
        await game(-3_600_000, null);
        assert.deepEqual(await readTeamIds(3), [active.id, recent.id, upcoming.id]);
      } finally {
        await db.teamGame.deleteMany({ where: teams });
        await db.teamChallenge.deleteMany({ where: { id: { in: challenges } } });
        await db.team.deleteMany({ where: { id: { in: Object.values(teams) } } });
      }
    });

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
    const getHome = async () => {
      const response = await fetch(`${base}/api/public/v1/discovery/now?limit=50&order=soonest`);
      assert.equal(response.status, 200);
      return discoveryNowResponseSchema.parse(await response.json()).items;
    };
    const homeShare = (id: string, cookie: string, method: string) =>
      fetch(`${base}/api/v1/events/${id}/home-now-share`, { method, headers: headers(cookie) });
    assert.ok(!(await getHome()).some((item) => item.sourceId === savedLocal.id));
    assert.equal((await homeShare(savedLocal.id, founderCookie, "PUT")).status, 403);
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal((await homeShare(savedLocal.id, outsiderCookie, "PUT")).status, 204);
    }
    const homeItems = (await getHome()).filter((item) => item.sourceId === savedLocal.id);
    assert.equal(homeItems.length, 1);
    assert.ok(!JSON.stringify(homeItems).includes(localFixture.address));
    assert.equal((await homeShare(savedLocal.id, outsiderCookie, "DELETE")).status, 204);
    assert.ok(!(await getHome()).some((item) => item.sourceId === savedLocal.id));
    const optedIn = await createLocal({
      ...localFixture,
      play: { ...localFixture.play, shareToHomeNow: true },
    });
    assert.equal(optedIn.status, 201);
    const { id: optedInId } = await optedIn.json();
    assert.ok((await getHome()).some((item) => item.sourceId === optedInId));
    await t.test(
      "section layout keeps an eligible Play card behind the Watch source cap",
      async () => {
        const now = new Date();
        const { userId } = await db.userPresentation.findUniqueOrThrow({
          where: { username: "discovery_privacy_founder" },
          select: { userId: true },
        });
        const venue = await db.place.create({
          data: {
            name: "Separated source caps",
            slug: randomUUID(),
            address: "Fixture address",
            moderationStatus: "APPROVED",
            suggestedByUserId: userId,
          },
        });
        const watches = Array.from({ length: 4 }, (_, index) => ({
          id: randomUUID(),
          type: "WATCH" as const,
          timezone: "Africa/Tunis",
          title: "Watch cap fixture",
          placeId: venue.id,
          createdByUserId: userId,
          startsAt: new Date(+now + (index + 1) * 60_000),
          endsAt: new Date(+now + (index + 20) * 60_000),
        }));
        try {
          await db.event.createMany({ data: watches });
          for (const [path, cookie] of [
            ["/api/public/v1/discovery/now", undefined],
            ["/api/v1/discovery/now", outsiderCookie],
          ] as const) {
            const response = await fetch(
              base + path + "?limit=1&order=soonest&layout=sections",
              cookie ? { headers: headers(cookie) } : undefined,
            );
            assert.equal(response.status, 200);
            const { items } = discoveryNowResponseSchema.parse(await response.json());
            assert.ok(items.some((item) => item.sourceId === optedInId));
            assert.ok(items.some((item) => item.activityType === "WATCH_EVENT"));
          }
        } finally {
          await db.event.deleteMany({ where: { placeId: venue.id } });
          await db.place.delete({ where: { id: venue.id } });
        }
      },
    );
    const privateOptIn = await createLocal({
      ...localFixture,
      play: { ...localFixture.play, visibility: "PRIVATE", shareToHomeNow: true },
    });
    assert.equal(privateOptIn.status, 400);
    assert.equal((await homeShare(optedInId, outsiderCookie, "GET")).status, 200);
    const pastKickoff = new Date(Date.now() - 1_000);
    await db.event.update({ where: { id: optedInId }, data: { startsAt: pastKickoff } });
    assert.ok(!(await getHome()).some((item) => item.sourceId === optedInId));
    assert.equal((await homeShare(optedInId, outsiderCookie, "PUT")).status, 409);
    assert.equal((await homeShare(optedInId, outsiderCookie, "DELETE")).status, 204);
    await db.event.update({
      where: { id: optedInId },
      data: { startsAt: new Date(localFixture.startsAt) },
    });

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
    await t.test("Home opt-out removes a shared game only from Home until re-shared", async () => {
      const signedInHome = async () => {
        const response = await fetch(`${base}/api/v1/discovery/now?limit=50`, {
          headers: headers(founderCookie),
        });
        assert.equal(response.status, 200);
        return discoveryNowResponseSchema.parse(await response.json()).items;
      };
      const present = (items: { sourceId: string }[]) =>
        items.some(({ sourceId }) => sourceId === postedId);
      assert.ok(present(await signedInHome()), "an undecided game retains its member placement");
      assert.ok(!present(await getHome()), "an undecided community-free game stays off guest Home");
      for (const [method, expected] of [
        ["PUT", true],
        ["DELETE", false],
        ["PUT", true],
      ] as const) {
        assert.equal((await homeShare(postedId, founderCookie, method)).status, 204);
        assert.equal(present(await getHome()), expected, `guest after ${method}`);
        assert.equal(present(await signedInHome()), expected, `member after ${method}`);
        assert.ok((await boardItems(founderCookie, groupPath)).some(({ id }) => id === postedId));
      }
    });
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
    const eventOwner = await db.event.findUniqueOrThrow({
      where: { id: openEvent.id },
      select: { createdByUserId: true },
    });
    const venue = await db.place.create({
      data: {
        name: "Approved pitch fixture",
        slug: "approved-pitch-discovery-fixture",
        suggestedByUserId: eventOwner.createdByUserId,
        address: "Not part of the Home projection",
        latitude: 36.8,
        longitude: 10.18,
        moderationStatus: "APPROVED",
        discoveries: { create: [{ kind: "WATCH_SPOT" }, { kind: "GEAR_UP" }] },
        gearUpShop: {
          create: {
            moderationStatus: "APPROVED",
            offerTypes: ["GEAR"],
            sports: ["FOOTBALL"],
            categories: ["BALLS"],
          },
        },
        images: { create: { imageUrl: "https://example.test/approved-pitch.webp" } },
      },
    });
    try {
      const owner = eventOwner.createdByUserId;
      const product = await db.gearUpProduct.create({
        data: {
          shopPlaceId: venue.id,
          title: "Fixture football",
          description: "Practice football",
          sports: ["FOOTBALL"],
          category: "BALLS",
        },
      });
      const taxonomy = await db.helpTaxonomySubcategory.create({
        data: {
          id: "home-fixture-category",
          requestType: "SPORT",
          sport: "OTHER",
          slug: "home-fixture-category",
          label: "Fixture category",
          sortOrder: 900,
        },
      });
      const need = await db.helpTaxonomyNeed.create({
        data: {
          id: "home-fixture-need",
          subcategoryId: taxonomy.id,
          slug: "home-fixture-need",
          label: "Fixture need",
          kind: "PRODUCT",
          sortOrder: 900,
          surfaces: { create: [{ surface: "DONATIONS" }] },
        },
      });
      const donation = await db.donationOffer.create({
        data: {
          createdByUserId: owner,
          audienceScope: "PUBLIC",
          donationType: "SPORT",
          sport: "OTHER",
          subcategoryId: taxonomy.id,
          needId: need.id,
          title: "Fixture donation",
          description: "One donated item",
          quantityOffered: 2,
          condition: "GOOD",
        },
      });
      const sharedFixture = {
        createdByUserId: owner,
        category: "ITEM" as const,
        description: "Fixture description not projected on Home",
        fullAddress: "Home fixture private address",
      };
      const [publicHelp, memberHelp, expiredHelp, fundraiser, offer, memberRide] =
        await Promise.all([
          db.helpRequest.create({
            data: { ...sharedFixture, title: "Public fixture request", audienceScope: "PUBLIC" },
          }),
          db.helpRequest.create({
            data: {
              ...sharedFixture,
              title: "Member fixture request",
              audienceScope: "HOOMA_COMMUNITY",
              audienceCommunityId: community.id,
            },
          }),
          db.helpRequest.create({
            data: {
              ...sharedFixture,
              title: "Expired fixture request",
              audienceScope: "PUBLIC",
              expiresAt: new Date(Date.now() - 60_000),
            },
          }),
          db.fundraiser.create({
            data: {
              createdByUserId: owner,
              audienceScope: "PUBLIC",
              category: "EQUIPMENT_GEAR",
              title: "Fixture equipment fund",
              summary: "Training equipment",
              description: "Training equipment fund",
              goalAmountMinor: 10000,
              currency: "TND",
            },
          }),
          db.rideOffer.create({
            data: {
              driverUserId: owner,
              customDestinationLabel: "Fixture destination",
              originAreaLabel: "Fixture area",
              originLocationLabel: sharedFixture.fullAddress,
              originLatitude: 36.8,
              originLongitude: 10.2,
              departureAt: new Date(Date.now() + 3_600_000),
              totalSeats: 2,
            },
          }),
          db.rideRequest.create({
            data: {
              requesterUserId: owner,
              customDestinationLabel: "Member Ride destination",
              pickupAreaLabel: "Member Ride area",
              pickupLocationLabel: sharedFixture.fullAddress,
              desiredDepartureAt: new Date(Date.now() + 3_600_000),
              expiresAt: new Date(Date.now() + 1_800_000),
              passengerCount: 2,
              audienceScope: "COMMUNITY",
              communityAudiences: { create: { communityId: community.id } },
            },
          }),
        ]);
      const board = async (cookie?: string) => {
        const path = cookie ? "/api/v1/discovery/now" : "/api/public/v1/discovery/now";
        const response = await fetch(`${base}${path}?limit=50&order=soonest`, {
          headers: cookie ? headers(cookie) : undefined,
        });
        assert.equal(response.status, 200);
        if (cookie) assert.equal(response.headers.get("cache-control"), "private, no-store");
        const payload = discoveryNowResponseSchema.parse(await response.json());
        assert.notEqual(payload.partial, true, "all canonical readers succeeded");
        assert.ok(!JSON.stringify(payload).includes(sharedFixture.fullAddress));
        return payload.items;
      };
      try {
        assert.equal((await fetch(`${base}/api/v1/discovery/now?order=soonest`)).status, 401);
        const publicItems = await board();
        for (const [type, sourceId] of [
          ["HELP_REQUEST", publicHelp.id],
          ["FUNDRAISER", fundraiser.id],
          ["RIDE_OFFERED", offer.id],
          ["PLACE_LISTING", venue.id],
          ["GEAR_UP_PRODUCT", product.id],
          ["DONATION_OFFER", donation.id],
        ])
          assert.ok(
            publicItems.some((item) => item.activityType === type && item.sourceId === sourceId),
            type,
          );
        for (const items of [publicItems, await board(outsiderCookie)]) {
          for (const excluded of [memberHelp.id, memberRide.id, expiredHelp.id])
            assert.ok(!items.some((item) => item.sourceId === excluded));
        }

        const watch = await db.event.create({
          data: {
            createdByUserId: owner,
            placeId: venue.id,
            type: "WATCH",
            title: "Watch artwork audit",
            startsAt: new Date(Date.now() + 3600_000),
            timezone: "Africa/Tunis",
          },
        });
        const poster = "https://example.test/watch-uploaded.webp";
        await db.watchCulturalEventDetails.create({
          data: { eventId: watch.id, culturalCategory: "SCREENING", imageUrl: poster },
        });
        try {
          const detail = await fetch(`${base}/api/public/v1/events/${watch.id}`);
          assert.equal(detail.status, 200);
          assert.ok(JSON.stringify(await detail.json()).includes(poster));
          const watchCard = (await board()).find((item) => item.sourceId === watch.id);
          assert.equal(
            watchCard?.coverUrl,
            poster,
            "the uploaded Watch poster precedes the venue cover",
          );
          assert.equal(
            watchCard?.publicVenue?.coverUrl,
            "https://example.test/approved-pitch.webp",
          );
          await db.watchCulturalEventDetails.update({
            where: { eventId: watch.id },
            data: { imageUrl: null },
          });
          const withoutPoster = (await board()).find((item) => item.sourceId === watch.id);
          assert.ok(
            !withoutPoster?.coverUrl,
            "without an uploaded poster the venue remains the fallback",
          );
          assert.equal(
            withoutPoster?.publicVenue?.coverUrl,
            "https://example.test/approved-pitch.webp",
          );
        } finally {
          await db.watchCulturalEventDetails.delete({ where: { eventId: watch.id } });
          await db.event.delete({ where: { id: watch.id } });
        }

        const restrictedDonation = await db.donationOffer.create({
          data: {
            createdByUserId: owner,
            audienceScope: "HOOMA_COMMUNITY",
            audienceCommunityId: community.id,
            donationType: "SPORT",
            sport: "OTHER",
            subcategoryId: taxonomy.id,
            needId: need.id,
            title: "Member donation fixture",
            description: "One donated item for a member",
            quantityOffered: 1,
            condition: "GOOD",
          },
        });
        const reserved = await db.donationOffer.createManyAndReturn({
          data: Array.from({ length: 30 }, (_, i) => ({
            createdByUserId: owner,
            audienceScope: "PUBLIC",
            donationType: "SPORT",
            sport: "OTHER",
            subcategoryId: taxonomy.id,
            needId: need.id,
            title: `Temporary reserved donation ${i}`,
            description: "Audit fixture",
            quantityOffered: 1,
            condition: "GOOD",
            status: "OPEN",
            createdAt: new Date(Date.now() + i + 1000),
          })),
          select: { id: true },
        });
        try {
          const claimant = await db.user.create({ data: {} });
          try {
            await db.donationClaim.createMany({
              data: reserved.map(({ id }) => ({
                id: randomUUID(),
                donationOfferId: id,
                claimantUserId: claimant.id,
                quantity: 1,
                message: "Audit claim",
                status: "ACCEPTED",
                acceptedAt: new Date(),
              })),
            });
            const ids = (items: Awaited<ReturnType<typeof board>>) =>
              items
                .filter((item) => item.activityType === "DONATION_OFFER")
                .map((item) => item.sourceId)
                .sort();
            assert.deepEqual(
              ids(await board()),
              [donation.id],
              "reserved offers cannot fill the public window",
            );
            assert.deepEqual(
              ids(await board(outsiderCookie)),
              [donation.id],
              "non-members never see the restricted offer",
            );
            assert.deepEqual(
              ids(await board(founderCookie)),
              [donation.id, restrictedDonation.id].sort(),
              "available member offers and public offers both survive the cutoff",
            );
          } finally {
            await db.donationClaim.deleteMany({ where: { claimantUserId: claimant.id } });
            await db.user.delete({ where: { id: claimant.id } });
          }
        } finally {
          await db.donationOffer.deleteMany({
            where: { id: { in: [...reserved.map(({ id }) => id), restrictedDonation.id] } },
          });
        }
        const memberItems = await board(founderCookie);
        assert.ok(memberItems.some((item) => item.sourceId === memberHelp.id));
        assert.equal(
          memberItems.find((item) => item.sourceId === memberRide.id)?.href,
          `/rides/requests/${memberRide.id}?community=${community.id}`,
        );
      } finally {
        await db.donationOffer.delete({ where: { id: donation.id } });
        await db.helpTaxonomyNeed.delete({ where: { id: need.id } });
        await db.helpTaxonomySubcategory.delete({ where: { id: taxonomy.id } });
        await db.rideRequest.delete({ where: { id: memberRide.id } });
        await db.rideOffer.delete({ where: { id: offer.id } });
        await db.fundraiser.delete({ where: { id: fundraiser.id } });
        await db.helpRequest.deleteMany({
          where: { id: { in: [publicHelp.id, memberHelp.id, expiredHelp.id] } },
        });
      }
      async function homeFixture() {
        const response = await fetch(`${base}/api/public/v1/discovery/now?limit=50&order=soonest`);
        assert.equal(response.status, 200);
        const { items } = discoveryNowResponseSchema.parse(await response.json());
        assert.ok(!items.some(({ sourceId }) => sourceId === privateEvent.id));
        const item = items.find(({ sourceId }) => sourceId === openEvent.id);
        assert.ok(item);
        return item;
      }
      await db.event.update({ where: { id: openEvent.id }, data: { placeId: venue.id } });
      const item = await homeFixture();
      assert.deepEqual(item.publicVenue, {
        name: venue.name,
        coverUrl: "https://example.test/approved-pitch.webp",
        point: { latitude: 36.8, longitude: 10.18 },
      });
      assert.equal(item.displayUntil, item.startsAt);
      await db.place.update({ where: { id: venue.id }, data: { moderationStatus: "PENDING" } });
      assert.equal((await homeFixture()).publicVenue, null);
    } finally {
      await db.event.update({ where: { id: openEvent.id }, data: { placeId: null } });
      await db.place.delete({ where: { id: venue.id } });
    }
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
