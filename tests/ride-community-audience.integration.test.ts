import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { rideCommunityBoardFeedSchema } from "@hooma/contracts/rides";
import {
  PrismaClient,
  communityRequestAudienceWhere as audienceRule,
  createRideEligibility,
  getDatabaseClient,
} from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";
import { PrismaRideCommunityInteractionRepository } from "../apps/api/src/modules/rides/requests/infrastructure/prisma-ride-community-interaction.repository.js";
import { communityRequestAudienceWhere } from "../apps/api/src/modules/rides/shared/infrastructure/ride-community-audience.js";
import { createRideApi } from "../packages/frontend/src/rides/api.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for Ride Community audience integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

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

function futureDate(minutesFromNow: number) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

async function createCommunity(base: string, founderCookie: string, name: string) {
  const response = await fetch(`${base}/api/v1/communities`, {
    method: "POST",
    headers: headers(founderCookie),
    body: JSON.stringify({ name }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string; name: string; slug: string };
}

async function joinCommunity(base: string, cookie: string, communityId: string) {
  const response = await fetch(`${base}/api/v1/communities/${communityId}/join`, {
    method: "POST",
    headers: headers(cookie),
  });
  assert.equal(response.status, 201);
}

async function createRideRequest(
  base: string,
  cookie: string,
  label: string,
  audience: unknown,
  desiredDepartureAt = futureDate(90),
) {
  const response = await fetch(`${base}/api/v1/rides/requests`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      context: "MATCHDAY",
      destination: {
        type: "CUSTOM",
        customDestinationLabel: label,
        latitude: 36.8,
        longitude: 10.2,
      },
      pickupAreaLabel: `${label} pickup area`,
      desiredDepartureAt,
      passengerCount: 2,
      compensationTerms: { type: "FREE" },
      expiresAt: futureDate(45),
      note: "Meet near the public gate.",
      audience,
    }),
  });
  return response;
}

async function communityRideIds(base: string, cookie: string, communityId: string) {
  const response = await fetch(`${base}/api/v1/rides/communities/${communityId}/requests`, {
    headers: headers(cookie),
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { items: Array<{ id: string; href: string }> };
  assert.doesNotMatch(
    JSON.stringify(payload),
    /"(?:latitude|longitude|customDestinationLocation)"/,
  );
  return payload.items.map((item) => ({ id: item.id, href: item.href }));
}

async function publicRideIds(base: string, path = "/api/public/v1/rides/requests") {
  const response = await fetch(`${base}${path}`);
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { items: Array<{ id: string }> };
  return payload.items.map((item) => item.id);
}

test("Community RideRequest audience targets one HOOMA without global public leakage", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ride_one_${Date.now().toString(36)}`;
  const createdUserIds: string[] = [];
  const createdCommunityIds: string[] = [];
  const createdRideRequestIds: string[] = [];

  try {
    const founder = await register(base, `${suffix}_founder`);
    const requester = await register(base, `${suffix}_requester`);
    const viewer = await register(base, `${suffix}_viewer`);
    await seedDriverCard(db, viewer.userId);
    const outsider = await register(base, `${suffix}_outsider`);
    await seedDriverCard(db, outsider.userId);
    createdUserIds.push(founder.userId, requester.userId, viewer.userId, outsider.userId);

    const communityA = await createCommunity(base, founder.cookie, `${suffix} A`);
    const communityB = await createCommunity(base, founder.cookie, `${suffix} B`);
    createdCommunityIds.push(communityA.id, communityB.id);
    await joinCommunity(base, requester.cookie, communityA.id);
    await joinCommunity(base, requester.cookie, communityB.id);
    await joinCommunity(base, viewer.cookie, communityA.id);
    await joinCommunity(base, viewer.cookie, communityB.id);

    const response = await createRideRequest(base, requester.cookie, `${suffix} request`, {
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: communityA.id,
    });
    assert.equal(response.status, 201);
    const rideRequest = (await response.json()) as {
      id: string;
      requesterUserId: string;
      audience: { scope: string; communities: Array<{ id: string; name: string }> };
    };
    createdRideRequestIds.push(rideRequest.id);
    assert.equal(rideRequest.requesterUserId, requester.userId);
    assert.deepEqual(
      rideRequest.audience.communities.map((community) => community.id),
      [communityA.id],
    );

    assert.equal(await db.rideRequest.count({ where: { id: rideRequest.id } }), 1);
    assert.deepEqual(
      (
        await db.rideRequestCommunityAudience.findMany({
          where: { rideRequestId: rideRequest.id },
          select: { communityId: true },
        })
      ).map((row) => row.communityId),
      [communityA.id],
    );
    assert.equal((await publicRideIds(base)).includes(rideRequest.id), false);
    assert.equal(
      (await publicRideIds(base, "/api/public/v1/rides/requests?context=MATCHDAY")).includes(
        rideRequest.id,
      ),
      false,
    );

    const publicDetail = await fetch(`${base}/api/public/v1/rides/requests/${rideRequest.id}`);
    assert.equal(publicDetail.status, 404);
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityA.id))[0]?.id,
      rideRequest.id,
    );
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityA.id))[0]?.href,
      "/rides?context=MATCHDAY",
    );
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityB.id)).some(
        (item) => item.id === rideRequest.id,
      ),
      false,
    );
    const outsiderFeed = await fetch(`${base}/api/v1/rides/communities/${communityA.id}/requests`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(outsiderFeed.status, 403);

    const mine = await fetch(`${base}/api/v1/rides/mine`, { headers: headers(requester.cookie) });
    assert.equal(mine.status, 200);
    assert.equal(
      ((await mine.json()) as { requests: { items: Array<{ id: string }> } }).requests.items.some(
        (item) => item.id === rideRequest.id,
      ),
      true,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.rideRequestCommunityAudience.deleteMany({
      where: { rideRequestId: { in: createdRideRequestIds } },
    });
    await db.rideRequest.deleteMany({ where: { id: { in: createdRideRequestIds } } });
    await db.communityMembership.deleteMany({
      where: { communityId: { in: createdCommunityIds } },
    });
    await db.community.deleteMany({ where: { id: { in: createdCommunityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
});

test("community Ride board orders departures before the 30-item cutoff and preserves the legacy feed", async () => {
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ride_board_${Date.now().toString(36)}`;
  const userIds: string[] = [];
  const communityIds: string[] = [];
  const rideIds: string[] = [];

  try {
    const requester = await register(base, `${suffix}_r`);
    const viewer = await register(base, `${suffix}_v`);
    await seedDriverCard(db, viewer.userId);
    userIds.push(requester.userId, viewer.userId);
    const community = await createCommunity(base, requester.cookie, `${suffix} A`);
    const other = await createCommunity(base, requester.cookie, `${suffix} B`);
    communityIds.push(community.id, other.id);
    await joinCommunity(base, viewer.cookie, community.id);

    const nearest = futureDate(75);
    const later = futureDate(90);
    const creationBase = Date.now() - 60_000;
    let firstExpiresAt: string | undefined;
    for (let index = 0; index < 31; index++) {
      const response = await createRideRequest(
        base,
        requester.cookie,
        `Ride ${index}`,
        {
          scope: "COMMUNITY",
          selection: "ONE",
          communityId: community.id,
        },
        index === 0 ? nearest : later,
      );
      assert.equal(response.status, 201, await response.clone().text());
      const created = (await response.json()) as { id: string; expiresAt: string };
      rideIds.push(created.id);
      if (index === 0) firstExpiresAt = created.expiresAt;
      await db.rideRequest.update({
        where: { id: created.id },
        data: { createdAt: new Date(creationBase + index * 1000) },
      });
    }
    const [first, expired, withdrawn, matched] = rideIds;
    assert.ok(first && expired && withdrawn && matched);
    await db.rideRequest.update({
      where: { id: first },
      data: {
        pickupLocationLabel: "Fixture secret pickup",
        pickupLatitude: 12.345678,
        pickupLongitude: 45.678912,
      },
    });

    const endpoint = `${base}/api/v1/rides/communities/${community.id}/requests`;
    const boardUrl = `${endpoint}?view=board&limit=30`;
    const read = async (url: string) => {
      const response = await fetch(url, { headers: headers(viewer.cookie) });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const raw = await response.text();
      assert.doesNotMatch(
        raw,
        /Fixture secret pickup|Meet near the public gate|12\.345678|45\.678912/,
      );
      return rideCommunityBoardFeedSchema.parse(JSON.parse(raw));
    };
    const board = await read(boardUrl);
    assert.deepEqual(
      board.items.map(({ id }) => id),
      [first, ...rideIds.slice(1).sort().slice(0, 29)],
    );
    assert.deepEqual(board.items[0], {
      id: first,
      status: "OPEN",
      destinationLabel: "Ride 0",
      pickupAreaLabel: "Ride 0 pickup area",
      desiredDepartureAt: nearest,
      passengerCount: 2,
      expiresAt: firstExpiresAt,
    });
    const api = createRideApi({ baseUrl: base, getHeaders: () => headers(viewer.cookie) });
    assert.deepEqual(await api.listCommunityBoardRequests(community.id), board);

    const legacy = await fetch(`${endpoint}?limit=30`, { headers: headers(viewer.cookie) });
    assert.equal(legacy.status, 200);
    const before = await legacy.json();
    assert.deepEqual(
      before.items.map(({ id }: { id: string }) => id),
      rideIds.slice(1).reverse(),
    );
    assert.equal(typeof before.nextCursor, "string");
    const legacyTail = await fetch(`${endpoint}?limit=30&cursor=${before.nextCursor}`, {
      headers: headers(viewer.cookie),
    });
    assert.equal(legacyTail.status, 200);
    assert.deepEqual(
      (await legacyTail.json()).items.map(({ id }: { id: string }) => id),
      [first],
    );

    await db.rideRequest.update({
      where: { id: expired },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    await db.rideRequest.update({ where: { id: withdrawn }, data: { status: "CANCELLED" } });
    await db.rideRequest.update({ where: { id: matched }, data: { status: "MATCHED" } });
    const remaining = await read(boardUrl);
    assert.deepEqual(
      remaining.items.map(({ id }) => id),
      [first, ...rideIds.slice(4).sort()],
    );
    const refused = async (url: string) => {
      const response = await fetch(url, { headers: headers(viewer.cookie) });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN");
    };
    await refused(boardUrl.replace(community.id, other.id));
    await joinCommunity(base, viewer.cookie, other.id);
    assert.deepEqual(await read(boardUrl.replace(community.id, other.id)), { items: [] });
    const invalidView = await fetch(`${endpoint}?view=board&cursor=${first}`, {
      headers: headers(viewer.cookie),
    });
    assert.equal(invalidView.status, 400);
    const leave = await fetch(`${base}/api/v1/communities/${community.id}/membership`, {
      method: "DELETE",
      headers: headers(viewer.cookie),
    });
    assert.equal(leave.status, 200);
    await refused(boardUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.rideRequest.deleteMany({ where: { id: { in: rideIds } } });
    await db.community.deleteMany({ where: { id: { in: communityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: userIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: userIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }
});

test("ALL_CURRENT resolves exact current HOOMAs and lifecycle removes the same request", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ride_all_${Date.now().toString(36)}`;
  const createdUserIds: string[] = [];
  const createdCommunityIds: string[] = [];
  const createdRideRequestIds: string[] = [];

  try {
    const founder = await register(base, `${suffix}_founder`);
    const requester = await register(base, `${suffix}_requester`);
    const viewer = await register(base, `${suffix}_viewer`);
    await seedDriverCard(db, viewer.userId);
    createdUserIds.push(founder.userId, requester.userId, viewer.userId);

    const communityA = await createCommunity(base, founder.cookie, `${suffix} A`);
    const communityB = await createCommunity(base, founder.cookie, `${suffix} B`);
    const communityC = await createCommunity(base, founder.cookie, `${suffix} C`);
    const communityD = await createCommunity(base, founder.cookie, `${suffix} D`);
    createdCommunityIds.push(communityA.id, communityB.id, communityC.id, communityD.id);
    for (const community of [communityA, communityB, communityC]) {
      await joinCommunity(base, requester.cookie, community.id);
    }
    for (const community of [communityA, communityB, communityC, communityD]) {
      await joinCommunity(base, viewer.cookie, community.id);
    }

    const response = await createRideRequest(base, requester.cookie, `${suffix} request`, {
      scope: "COMMUNITY",
      selection: "ALL_CURRENT",
    });
    assert.equal(response.status, 201);
    const rideRequest = (await response.json()) as {
      id: string;
      audience: { scope: string; communities: Array<{ id: string }> };
    };
    createdRideRequestIds.push(rideRequest.id);
    assert.equal(rideRequest.audience.scope, "COMMUNITY");
    assert.deepEqual(
      rideRequest.audience.communities.map((community) => community.id).sort(),
      [communityA.id, communityB.id, communityC.id].sort(),
    );
    assert.deepEqual(
      (
        await db.rideRequestCommunityAudience.findMany({
          where: { rideRequestId: rideRequest.id },
          select: { communityId: true },
        })
      )
        .map((row) => row.communityId)
        .sort(),
      [communityA.id, communityB.id, communityC.id].sort(),
    );
    assert.equal((await publicRideIds(base)).includes(rideRequest.id), false);

    for (const community of [communityA, communityB, communityC]) {
      assert.equal(
        (await communityRideIds(base, viewer.cookie, community.id))[0]?.id,
        rideRequest.id,
      );
    }
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityD.id)).some(
        (item) => item.id === rideRequest.id,
      ),
      false,
    );

    await joinCommunity(base, requester.cookie, communityD.id);
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityD.id)).some(
        (item) => item.id === rideRequest.id,
      ),
      false,
    );

    const leaveB = await fetch(`${base}/api/v1/communities/${communityB.id}/membership`, {
      method: "DELETE",
      headers: headers(requester.cookie),
    });
    assert.equal(leaveB.status, 200);
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityA.id))[0]?.id,
      rideRequest.id,
    );
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityB.id)).some(
        (item) => item.id === rideRequest.id,
      ),
      false,
    );
    assert.equal(
      (await communityRideIds(base, viewer.cookie, communityC.id))[0]?.id,
      rideRequest.id,
    );

    const cancel = await fetch(`${base}/api/v1/rides/requests/${rideRequest.id}/cancel`, {
      method: "POST",
      headers: headers(requester.cookie),
    });
    assert.equal(cancel.status, 200);
    for (const community of [communityA, communityC]) {
      assert.equal(
        (await communityRideIds(base, viewer.cookie, community.id)).some(
          (item) => item.id === rideRequest.id,
        ),
        false,
      );
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.rideRequestCommunityAudience.deleteMany({
      where: { rideRequestId: { in: createdRideRequestIds } },
    });
    await db.rideRequest.deleteMany({ where: { id: { in: createdRideRequestIds } } });
    await db.communityMembership.deleteMany({
      where: { communityId: { in: createdCommunityIds } },
    });
    await db.community.deleteMany({ where: { id: { in: createdCommunityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
});

test("Community audience needs one shared targeted active HOOMA for feed, detail, Whistle and response", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ride_sh_${Date.now().toString(36)}`;
  const createdUserIds: string[] = [];
  const createdCommunityIds: string[] = [];
  const createdRideRequestIds: string[] = [];

  try {
    const founder = await register(base, `${suffix}_founder`);
    const requester = await register(base, `${suffix}_requester`);
    const inA = await register(base, `${suffix}_ina`);
    await seedDriverCard(db, inA.userId);
    const inB = await register(base, `${suffix}_inb`);
    await seedDriverCard(db, inB.userId);
    const stranger = await register(base, `${suffix}_stranger`);
    await seedDriverCard(db, stranger.userId);
    createdUserIds.push(founder.userId, requester.userId, inA.userId, inB.userId, stranger.userId);

    const communityA = await createCommunity(base, founder.cookie, `${suffix} A`);
    const communityB = await createCommunity(base, founder.cookie, `${suffix} B`);
    createdCommunityIds.push(communityA.id, communityB.id);
    await joinCommunity(base, requester.cookie, communityA.id);
    await joinCommunity(base, requester.cookie, communityB.id);
    await joinCommunity(base, inA.cookie, communityA.id);
    await joinCommunity(base, inB.cookie, communityB.id);

    const created = await createRideRequest(base, requester.cookie, `${suffix} request`, {
      scope: "COMMUNITY",
      selection: "ALL_CURRENT",
    });
    assert.equal(created.status, 201);
    const rideRequest = (await created.json()) as { id: string };
    createdRideRequestIds.push(rideRequest.id);

    // A driver-selection Request accepts driver responses through the real submission path.
    await db.rideRequest.update({
      where: { id: rideRequest.id },
      data: {
        matchDayLeg: "TO_GAME",
        pickupLocationLabel: "Private kerb spot",
        pickupLatitude: 12.3456789,
        pickupLongitude: 45.6789012,
      },
    });
    const respond = (cookie: string) =>
      fetch(`${base}/api/v1/rides/requests/${rideRequest.id}/responses`, {
        method: "POST",
        headers: headers(cookie),
      });
    const savedResponses = (driverUserId: string) =>
      db.rideRequestDriverResponse.count({
        where: { rideRequestId: rideRequest.id, driverUserId },
      });

    const whistle = (userId: string) =>
      container.rideRequestService.requireWhistleRead(userId, rideRequest.id).then(
        () => true,
        () => false,
      );
    const responseRule = async (userId: string) =>
      (await db.rideRequest.findFirst({
        where: communityRequestAudienceWhere({
          viewerUserId: userId,
          rideRequestId: rideRequest.id,
        }),
        select: { id: true },
      })) !== null;
    const detailRead = (cookie: string, communityId: string) =>
      fetch(`${base}/api/v1/rides/communities/${communityId}/requests/${rideRequest.id}`, {
        headers: headers(cookie),
      });
    const detailStatus = async (cookie: string, communityId: string) =>
      (await detailRead(cookie, communityId)).status;
    const privatePickup = /12\.3456789|45\.6789012|Private kerb spot/;

    // Each member reaches the Request through the one Community they share with the requester.
    const memberRead = await detailRead(inA.cookie, communityA.id);
    assert.equal(memberRead.status, 200);
    const memberText = await memberRead.text();
    assert.deepEqual(JSON.parse(memberText).destinationLocation, {
      label: `${suffix} request`,
      latitude: 36.8,
      longitude: 10.2,
    });
    assert.doesNotMatch(memberText, privatePickup);
    assert.equal(await detailStatus(inB.cookie, communityB.id), 200);
    assert.equal(await whistle(inA.userId), true);
    assert.equal(await whistle(inB.userId), true);
    assert.equal(await responseRule(inA.userId), true);
    // A driver sharing no Community with the requester is denied and nothing is saved; a member of a
    // shared Community responds once.
    assert.equal((await respond(stranger.cookie)).status, 403);
    assert.equal(await savedResponses(stranger.userId), 0);
    assert.equal((await respond(inB.cookie)).status, 201);
    assert.equal(await savedResponses(inB.userId), 1);
    // The Community interaction read enforces the actual viewer's membership itself.
    const interactions = new PrismaRideCommunityInteractionRepository(db);
    const interactionFor = (viewerUserId: string, communityId: string) =>
      interactions.getActiveCommunityRequest({
        viewerUserId,
        communityId,
        requestId: rideRequest.id,
      });
    assert.equal(
      (await interactionFor(inB.userId, communityB.id))?.requesterUserId,
      requester.userId,
    );
    assert.equal(await interactionFor(stranger.userId, communityB.id), null);
    assert.equal(await interactionFor(inA.userId, communityB.id), null);
    // Membership in a targeted Community the Request was not shared into is not access.
    const unrelated = await detailRead(inA.cookie, communityB.id);
    assert.equal(unrelated.status, 404);
    assert.doesNotMatch(await unrelated.text(), /36\.8|10\.2|destinationLocation/);
    assert.equal(await detailStatus(stranger.cookie, communityB.id), 404);
    assert.equal(await whistle(stranger.userId), false);
    assert.equal(await responseRule(stranger.userId), false);

    // The requester leaves A but stays in targeted B: the A member shares no Community any more, so
    // read, Whistle and response all deny (the previous Whistle/response rule still allowed them).
    await db.communityMembership.updateMany({
      where: { communityId: communityA.id, userId: requester.userId },
      data: { leftAt: new Date() },
    });
    const lostAccess = await detailRead(inA.cookie, communityA.id);
    assert.equal(lostAccess.status, 404);
    assert.doesNotMatch(await lostAccess.text(), /36\.8|10\.2|destinationLocation/);
    assert.equal((await communityRideIds(base, inA.cookie, communityA.id)).length, 0);
    assert.equal(await whistle(inA.userId), false);
    assert.equal(await responseRule(inA.userId), false);
    assert.equal(await whistle(inB.userId), true);
    assert.equal(await responseRule(inB.userId), true);
    assert.equal((await respond(inA.cookie)).status, 403);
    assert.equal(await savedResponses(inA.userId), 0);

    // Viewer withdrawal from the shared Community removes access.
    await db.communityMembership.updateMany({
      where: { communityId: communityB.id, userId: inB.userId },
      data: { leftAt: new Date() },
    });
    assert.equal(await whistle(inB.userId), false);
    assert.equal(await responseRule(inB.userId), false);
    const withdrawn = await detailRead(inB.cookie, communityB.id);
    assert.equal(withdrawn.status, 404);
    assert.doesNotMatch(await withdrawn.text(), /36\.8|10\.2|destinationLocation/);
    await db.communityMembership.updateMany({
      where: { communityId: communityB.id, userId: inB.userId },
      data: { leftAt: null },
    });
    assert.equal(await whistle(inB.userId), true);

    // An archived shared Community and an expired Request both close access.
    await db.community.update({ where: { id: communityB.id }, data: { status: "ARCHIVED" } });
    assert.equal(await whistle(inB.userId), false);
    assert.equal(await responseRule(inB.userId), false);
    await db.community.update({ where: { id: communityB.id }, data: { status: "ACTIVE" } });
    assert.equal(await whistle(inB.userId), true);
    await db.rideRequest.update({
      where: { id: rideRequest.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal(await whistle(inB.userId), false);
    assert.equal(await responseRule(inB.userId), false);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.rideRequestCommunityAudience.deleteMany({
      where: { rideRequestId: { in: createdRideRequestIds } },
    });
    await db.rideRequest.deleteMany({ where: { id: { in: createdRideRequestIds } } });
    await db.communityMembership.deleteMany({
      where: { communityId: { in: createdCommunityIds } },
    });
    await db.community.deleteMany({ where: { id: { in: createdCommunityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
});

test("shared Ride eligibility: public board audience incl. owner, and exact accepted-response identity", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ride_el_${Date.now().toString(36)}`;
  const createdUserIds: string[] = [];
  const createdCommunityIds: string[] = [];
  const createdRideRequestIds: string[] = [];

  try {
    const founder = await register(base, `${suffix}_founder`);
    const owner = await register(base, `${suffix}_owner`);
    await seedDriverCard(db, owner.userId);
    const driverA = await register(base, `${suffix}_a`);
    await seedDriverCard(db, driverA.userId);
    const driverB = await register(base, `${suffix}_b`);
    await seedDriverCard(db, driverB.userId);
    const outsider = await register(base, `${suffix}_out`);
    await seedDriverCard(db, outsider.userId);
    createdUserIds.push(
      founder.userId,
      owner.userId,
      driverA.userId,
      driverB.userId,
      outsider.userId,
    );

    const community = await createCommunity(base, founder.cookie, `${suffix} A`);
    createdCommunityIds.push(community.id);
    for (const member of [owner, driverA, driverB])
      await joinCommunity(base, member.cookie, community.id);
    const created = await createRideRequest(base, owner.cookie, `${suffix} request`, {
      scope: "COMMUNITY",
      selection: "ALL_CURRENT",
    });
    assert.equal(created.status, 201);
    const request = (await created.json()) as { id: string };
    createdRideRequestIds.push(request.id);

    const eligibility = createRideEligibility(db);
    // The public board admits audience members, the Request owner included; nobody else.
    assert.deepEqual(await eligibility.authorizePublicOpenRequestActor(request.id, owner.userId), {
      ownerUserId: owner.userId,
      actorIsOwner: true,
    });
    assert.equal(
      (await eligibility.authorizePublicOpenRequestActor(request.id, driverA.userId))?.actorIsOwner,
      false,
    );
    assert.equal(
      await eligibility.authorizePublicOpenRequestActor(request.id, outsider.userId),
      null,
    );
    await container.rideRequestService.requireWhistlePost(owner.userId, request.id);
    await assert.rejects(
      container.rideRequestService.requireWhistlePost(outsider.userId, request.id),
    );
    assert.deepEqual(
      (
        await eligibility.filterPublicRequestRecipients(request.id, [
          driverA.userId,
          outsider.userId,
          driverB.userId,
          driverA.userId,
        ])
      ).sort(),
      [driverA.userId, driverB.userId].sort(),
    );
    // Leaving the shared Community removes a driver from the audience at once.
    await db.communityMembership.updateMany({
      where: { communityId: community.id, userId: driverB.userId },
      data: { leftAt: new Date() },
    });
    assert.deepEqual(
      await eligibility.filterPublicRequestRecipients(request.id, [driverB.userId]),
      [],
    );

    // Set-based fan-out: one bounded read however many candidates, and exactly the canonical rule.
    const statements: string[] = [];
    const logged = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
    logged.$on("query", (event) => statements.push(event.query));
    try {
      const bulk = createRideEligibility(logged);
      const fakeIds = Array.from({ length: 190 }, (_, index) => `${suffix}_ghost_${index}`);
      const matrixRecipients = async (candidates: string[]) => ({
        batched: (await bulk.filterPublicRequestRecipients(request.id, candidates)).sort(),
        perViewer: (
          await Promise.all(
            [...new Set(candidates)].map(async (viewerUserId) =>
              (await db.rideRequest.findFirst({
                where: audienceRule({ viewerUserId, rideRequestId: request.id }),
                select: { id: true },
              }))
                ? viewerUserId
                : null,
            ),
          )
        )
          .filter((id): id is string => id !== null)
          .sort(),
      });
      const everyone = [
        owner.userId,
        driverA.userId,
        driverB.userId,
        outsider.userId,
        driverA.userId,
        ...fakeIds,
      ];

      statements.length = 0;
      // driverB left the shared Community above: owner and driverA remain, outsider never was.
      const before = await matrixRecipients(everyone);
      assert.deepEqual(before.batched, [owner.userId, driverA.userId].sort());
      assert.deepEqual(before.batched, before.perViewer);
      statements.length = 0;
      await bulk.filterPublicRequestRecipients(request.id, everyone);
      assert.ok(
        statements.length <= 4,
        `fan-out must not scale with candidates (issued ${statements.length} statements)`,
      );

      // Another Community the requester does not belong to never qualifies, even with the Request open.
      const otherCommunity = await createCommunity(base, founder.cookie, `${suffix} other`);
      createdCommunityIds.push(otherCommunity.id);
      await joinCommunity(base, outsider.cookie, otherCommunity.id);
      const two = await matrixRecipients([outsider.userId, driverA.userId]);
      assert.deepEqual(two.batched, [driverA.userId]);
      assert.deepEqual(two.batched, two.perViewer);

      // Archived targeted Community, then an expired Request: nobody qualifies, in both forms.
      await db.community.update({ where: { id: community.id }, data: { status: "ARCHIVED" } });
      const archived = await matrixRecipients([owner.userId, driverA.userId]);
      assert.deepEqual(archived.batched, []);
      assert.deepEqual(archived.batched, archived.perViewer);
      await db.community.update({ where: { id: community.id }, data: { status: "ACTIVE" } });
      assert.deepEqual(
        (await matrixRecipients([owner.userId, driverA.userId])).batched,
        [owner.userId, driverA.userId].sort(),
      );
      await db.rideRequest.update({
        where: { id: request.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const expired = await matrixRecipients([owner.userId, driverA.userId]);
      assert.deepEqual(expired.batched, []);
      assert.deepEqual(expired.batched, expired.perViewer);
      await db.rideRequest.update({
        where: { id: request.id },
        data: { expiresAt: new Date(Date.now() + 45 * 60_000) },
      });

      // The candidate limit is explicit, never a silent truncation.
      await assert.rejects(
        bulk.filterPublicRequestRecipients(
          request.id,
          Array.from({ length: 201 }, (_, index) => `${suffix}_cap_${index}`),
        ),
        RangeError,
      );
    } finally {
      await logged.$disconnect();
    }

    // Private conversation: keyed by the exact response identity, never "whoever is selected now".
    const responseA = await db.rideRequestDriverResponse.create({
      data: { rideRequestId: request.id, driverUserId: driverA.userId, status: "ACCEPTED" },
    });
    const responseB = await db.rideRequestDriverResponse.create({
      data: { rideRequestId: request.id, driverUserId: driverB.userId, status: "OFFERED" },
    });
    await db.rideRequest.update({ where: { id: request.id }, data: { status: "MATCHED" } });
    assert.deepEqual(
      await eligibility.resolveLiveSelectedCounterpart(responseA.id, driverA.userId),
      { rideRequestId: request.id, counterpartUserId: owner.userId },
    );
    assert.deepEqual(await eligibility.resolveLiveSelectedCounterpart(responseA.id, owner.userId), {
      rideRequestId: request.id,
      counterpartUserId: driverA.userId,
    });
    assert.equal(
      await eligibility.resolveLiveSelectedCounterpart(responseA.id, driverB.userId),
      null,
    );
    assert.equal(
      await eligibility.resolveLiveSelectedCounterpart(responseB.id, driverB.userId),
      null,
    );

    // The selection is replaced by B on the same Request: A's response identity grants nothing.
    await db.rideRequestDriverResponse.update({
      where: { id: responseA.id },
      data: { status: "REJECTED" },
    });
    await db.rideRequestDriverResponse.update({
      where: { id: responseB.id },
      data: { status: "ACCEPTED" },
    });
    assert.equal(
      await eligibility.resolveLiveSelectedCounterpart(responseA.id, driverA.userId),
      null,
    );
    assert.equal(
      await eligibility.resolveLiveSelectedCounterpart(responseA.id, owner.userId),
      null,
    );
    assert.equal(
      (await eligibility.resolveLiveSelectedCounterpart(responseB.id, owner.userId))
        ?.counterpartUserId,
      driverB.userId,
    );
    // Cancelling the Request ends the live selection for the remaining response too.
    await db.rideRequest.update({ where: { id: request.id }, data: { status: "CANCELLED" } });
    assert.equal(
      await eligibility.resolveLiveSelectedCounterpart(responseB.id, owner.userId),
      null,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    await db.rideRequestCommunityAudience.deleteMany({
      where: { rideRequestId: { in: createdRideRequestIds } },
    });
    await db.rideRequest.deleteMany({ where: { id: { in: createdRideRequestIds } } });
    await db.communityMembership.deleteMany({
      where: { communityId: { in: createdCommunityIds } },
    });
    await db.community.deleteMany({ where: { id: { in: createdCommunityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
});

test("selected HOOMA and Athletes members get the existing offer, request and Whistle", async (t) => {
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const userIds: string[] = [];
  const communityIds: string[] = [];
  const athleteIds: string[] = [];
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    container.redis.close();
    await db.rideOffer.deleteMany({ where: { driverUserId: { in: userIds } } });
    await db.rideRequest.deleteMany({ where: { requesterUserId: { in: userIds } } });
    await db.athletesCommunity.deleteMany({ where: { id: { in: athleteIds } } });
    await db.community.deleteMany({ where: { id: { in: communityIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: userIds } } });
    await db.webCredential.deleteMany({ where: { userId: { in: userIds } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `offers_${Date.now().toString(36)}`;
  const driver = await register(base, `${suffix}_driver`);
  await seedDriverCard(db, driver.userId);
  const viewer = await register(base, `${suffix}_viewer`);
  await seedDriverCard(db, viewer.userId);
  userIds.push(driver.userId, viewer.userId);
  const communities = await Promise.all(
    ["A", "B", "C"].map((letter) => createCommunity(base, driver.cookie, `${suffix} ${letter}`)),
  );
  communityIds.push(...communities.map(({ id }) => id));
  const [a, b, c] = communityIds;
  assert.ok(a && b && c);
  await joinCommunity(base, viewer.cookie, a);
  const offer = await db.rideOffer.create({
    data: {
      driverUserId: driver.userId,
      customDestinationLabel: "Public destination",
      originAreaLabel: "Public pickup area",
      originLocationLabel: "Private fixture address",
      originLatitude: 36.8,
      originLongitude: 10.2,
      departureAt: new Date(futureDate(90)),
      totalSeats: 1,
    },
  });
  const athlete = await db.athletesCommunity.create({
    data: {
      slug: `${suffix}-athletes`,
      name: "Shared Athletes",
      sport: "CYCLING",
      createdByUserId: driver.userId,
      memberships: { create: { userId: driver.userId, role: "FOUNDER" } },
    },
  });
  athleteIds.push(athlete.id);
  const unsharedAthlete = await db.athletesCommunity.create({
    data: {
      slug: `${suffix}-unshared`,
      name: "Unshared Athletes",
      sport: "CYCLING",
      createdByUserId: viewer.userId,
      memberships: { create: { userId: viewer.userId, role: "FOUNDER" } },
    },
  });
  athleteIds.push(unsharedAthlete.id);
  const share = (cookie: string, communityIds: string[], athletesCommunityIds = [athlete.id]) =>
    fetch(`${base}/api/v1/rides/offers/${offer.id}/communities`, {
      method: "PUT",
      headers: headers(cookie),
      body: JSON.stringify({ communityIds, athletesCommunityIds }),
    });
  const board = (id: string, cookie = viewer.cookie) =>
    fetch(`${base}/api/v1/rides/communities/${id}/requests?view=board`, {
      headers: headers(cookie),
    });
  assert.equal((await share(viewer.cookie, [a])).status, 404);
  assert.equal((await share(driver.cookie, [a, b, a])).status, 200);
  assert.equal((await share(driver.cookie, [a, b])).status, 200);
  const outside = await createCommunity(base, viewer.cookie, `${suffix} outside`);
  communityIds.push(outside.id);
  assert.equal((await share(driver.cookie, [a, outside.id])).status, 403);
  assert.equal(await db.rideOfferCommunityAudience.count({ where: { rideOfferId: offer.id } }), 2);
  const refusedRequest = await createRideRequest(base, driver.cookie, "Refused destination", {
    scope: "COMMUNITY",
    selection: "SELECTED",
    communityIds: [a, outside.id],
  });
  assert.equal(refusedRequest.status, 403);
  assert.equal((await share(driver.cookie, [a], [unsharedAthlete.id])).status, 403);
  assert.equal(await db.rideOfferAthletesAudience.count({ where: { rideOfferId: offer.id } }), 1);
  const request = await createRideRequest(base, driver.cookie, "Request destination", {
    scope: "COMMUNITY",
    selection: "SELECTED",
    communityIds: [a, b, a],
    athletesCommunityIds: [athlete.id, athlete.id],
  });
  assert.equal(request.status, 201, await request.clone().text());
  const { id: requestId } = await request.json();
  assert.equal(
    await db.rideRequestCommunityAudience.count({ where: { rideRequestId: requestId } }),
    2,
  );

  const athletePath = `${base}/api/v1/rides/communities/${athlete.id}/requests`;
  const requestPath = `${athletePath}/${requestId}`;
  const whistlePath = `${base}/api/v1/whistles/contexts/RIDE/${requestId}`;
  // Use an Athletes-only audience first so existing HOOMA memberships cannot mask a missing Whistle grant.
  const editUrl = `${base}/api/v1/rides/requests/${requestId}`;
  const changeRequestAudience = async (hoomas: string[]) => {
    const response = await fetch(editUrl, {
      method: "PATCH",
      headers: headers(driver.cookie),
      body: JSON.stringify({
        audience: {
          scope: "COMMUNITY",
          selection: "SELECTED",
          communityIds: hoomas,
          athletesCommunityIds: [athlete.id],
        },
      }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    assert.ok(
      (await response.json()).audience.communities.some(
        ({ id, kind }: { id: string; kind?: string }) => id === athlete.id && kind === "ATHLETES",
      ),
    );
  };
  await changeRequestAudience([]);
  assert.equal(
    (await fetch(`${athletePath}?view=board&kind=ATHLETES`, { headers: headers(viewer.cookie) }))
      .status,
    403,
  );
  assert.equal((await fetch(whistlePath, { headers: headers(viewer.cookie) })).status, 403);
  await db.athletesMembership.create({
    data: { athletesCommunityId: athlete.id, userId: viewer.userId },
  });
  assert.equal(
    (await fetch(`${requestPath}?kind=ATHLETES`, { headers: headers(viewer.cookie) })).status,
    200,
  );
  const interaction = await fetch(`${requestPath}/interaction?kind=ATHLETES`, {
    headers: headers(viewer.cookie),
  });
  assert.equal(interaction.status, 200);
  assert.equal((await interaction.json()).canWhistle, true);
  assert.equal((await fetch(whistlePath, { headers: headers(viewer.cookie) })).status, 200);
  await changeRequestAudience([a, b]);
  await changeRequestAudience([a, b]);
  assert.equal(
    await db.rideRequestAthletesAudience.count({ where: { rideRequestId: requestId } }),
    1,
  );
  assert.equal((await board(b)).status, 403);
  await joinCommunity(base, viewer.cookie, b);
  await joinCommunity(base, viewer.cookie, c);
  const api = createRideApi({ baseUrl: base, getHeaders: () => headers(viewer.cookie) });
  for (const communityId of [a, b]) {
    const result = await api.listCommunityBoardRequests(communityId);
    assert.deepEqual(
      result.items.map(({ id }) => id),
      [requestId],
    );
    assert.deepEqual(result.offers, [
      {
        id: offer.id,
        destinationLabel: "Public destination",
        originAreaLabel: "Public pickup area",
        departureAt: offer.departureAt.toISOString(),
        availableSeats: 1,
      },
    ]);
    assert.equal(
      (
        await fetch(`${base}/api/v1/rides/communities/${communityId}/requests/${requestId}`, {
          headers: headers(viewer.cookie),
        })
      ).status,
      200,
    );
  }
  await db.rideOfferVehiclePhoto.create({
    data: {
      id: randomUUID(),
      rideOfferId: offer.id,
      objectKey: "private-storage-path-for-board-test",
      contentType: "image/webp",
      sizeBytes: 100,
    },
  });
  const athleteBoard = await api.listCommunityBoardRequests(athlete.id, undefined, "ATHLETES");
  assert.equal(athleteBoard.offers?.[0]?.id, offer.id);
  assert.equal(athleteBoard.offers?.[0]?.hasVehiclePhoto, true);
  assert.doesNotMatch(JSON.stringify(athleteBoard), /private-storage-path-for-board-test/);
  // This offer must keep its cover even when the public Home source's 30 rows exclude it.
  await db.rideOffer.createMany({
    data: Array.from({ length: 30 }, () => ({
      driverUserId: driver.userId,
      customDestinationLabel: "Earlier public offer",
      originAreaLabel: "Fixture area",
      departureAt: new Date(futureDate(20)),
      totalSeats: 1,
    })),
  });
  const guestHome = await fetch(`${base}/api/public/v1/discovery/now?limit=50&order=soonest`);
  assert.equal(guestHome.status, 200);
  assert.ok(
    !(await guestHome.json()).items.some(
      (item: { sourceId: string }) => item.sourceId === offer.id,
    ),
  );
  const memberHome = await fetch(`${base}/api/v1/discovery/now?limit=50`, {
    headers: headers(viewer.cookie),
  });
  assert.equal(memberHome.status, 200);
  const homeOffers = (await memberHome.json()).items.filter(
    (item: { sourceId: string }) => item.sourceId === offer.id,
  );
  assert.equal(homeOffers.length, 1);
  assert.equal(homeOffers[0].coverUrl, `/api/public/v1/rides/offers/${offer.id}/photo`);
  assert.equal(athleteBoard.items[0]?.id, requestId);
  assert.deepEqual(
    await api.listCommunityBoardRequests(unsharedAthlete.id, undefined, "ATHLETES"),
    { items: [] },
  );
  assert.deepEqual(await api.listCommunityBoardRequests(c), { items: [] });
  assert.equal((await fetch(`${base}/api/public/v1/rides/offers/${offer.id}`)).status, 200);

  for (const status of ["FULL", "DEPARTED", "COMPLETED", "CANCELLED", "EXPIRED"] as const) {
    await db.rideOffer.update({ where: { id: offer.id }, data: { status } });
    assert.equal((await api.listCommunityBoardRequests(a)).offers, undefined);
  }
  await db.rideOffer.update({
    where: { id: offer.id },
    data: { status: "OPEN", departureAt: new Date(Date.now() - 1000) },
  });
  assert.equal((await api.listCommunityBoardRequests(a)).offers, undefined);
  await db.rideOffer.update({ where: { id: offer.id }, data: { departureAt: offer.departureAt } });

  const seatPath = `${base}/api/v1/rides/offers/${offer.id}/participations`;
  const booked = await fetch(seatPath, {
    method: "POST",
    headers: headers(viewer.cookie),
    body: JSON.stringify({ seatCount: 1, termsVersion: offer.termsVersion }),
  });
  assert.equal(booked.status, 201, await booked.clone().text());
  const seat = await booked.json();
  const accepted = await fetch(`${seatPath}/${seat.id}/accept`, {
    method: "POST",
    headers: headers(driver.cookie),
  });
  assert.equal(accepted.status, 200, await accepted.clone().text());
  assert.equal((await api.listCommunityBoardRequests(a)).offers, undefined);
  await db.rideOffer.update({
    where: { id: offer.id },
    data: { departureAt: new Date(Date.now() - 1000) },
  });
  const history = await fetch(`${base}/api/v1/rides/offers/${offer.id}/history`, {
    headers: headers(viewer.cookie),
  });
  assert.equal(history.status, 200);
  assert.equal(
    (await db.rideParticipation.findUniqueOrThrow({ where: { id: seat.id } })).status,
    "ACCEPTED",
  );
  await db.rideRequest.update({ where: { id: requestId }, data: { status: "MATCHED" } });
  assert.deepEqual(await api.listCommunityBoardRequests(a), { items: [] });
});
