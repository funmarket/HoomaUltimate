import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient, type Prisma } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const db = getDatabaseClient();
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  RIDE_NOMINATIM_BASE_URL: "http://127.0.0.1:1",
});
const future = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const free = { type: "FREE" };
const split = { type: "SPLIT_GAS", basis: "PER_SEAT", amountMinor: 500, currency: "TND" };
const custom = { type: "CUSTOM", customDestinationLabel: "Public custom destination" };
const privateLocation = { label: "Confidential fixture location", latitude: 36.4, longitude: 10.8 };
const offerFields = () => ({
  departureAt: future(60).toISOString(),
  originAreaLabel: "Public area",
  originLocation: privateLocation,
  totalSeats: 3,
  waypoints: [{ sequence: 0, areaLabel: "Fixture waypoint" }],
});
const requestFields = () => ({
  desiredDepartureAt: future(60).toISOString(),
  pickupAreaLabel: "Public area",
  pickupLocation: privateLocation,
  expiresAt: future(45).toISOString(),
  passengerCount: 2,
});

async function fixture(t: TestContext) {
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  const placeIds: string[] = [];
  const eventIds: string[] = [];
  const communityIds: string[] = [];
  const token = randomUUID().replaceAll("-", "").slice(0, 12);
  t.after(async () => {
    try {
      await db.$transaction([
        db.rideOffer.deleteMany({ where: { driverUserId: { in: userIds } } }),
        db.rideRequest.deleteMany({ where: { requesterUserId: { in: userIds } } }),
        db.event.deleteMany({ where: { id: { in: eventIds } } }),
        db.place.deleteMany({ where: { id: { in: placeIds } } }),
        db.community.deleteMany({ where: { id: { in: communityIds } } }),
        db.user.deleteMany({ where: { id: { in: userIds } } }),
      ]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  const call = (
    path: string,
    account?: { cookie: string },
    method = "GET",
    data?: unknown,
    operationId?: string,
  ) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: config.WEB_ORIGIN,
        ...(account ? { cookie: account.cookie } : {}),
        ...(method === "POST" && /^\/api\/v1\/rides\/v2\/(offers|requests)$/.test(path)
          ? { "idempotency-key": operationId ?? randomUUID() }
          : {}),
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
  const register = async (suffix: string) => {
    const username = `r06_${token}_${suffix}`;
    const response = await call("/api/public/v1/auth/register", undefined, "POST", {
      loginUsername: username,
      password: "verified isolated test credential",
      displayUsername: username,
      displayName: username,
    });
    assert.equal(response.status, 201, await response.clone().text());
    const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
    assert(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    userIds.push(userId);
    return { userId, cookie };
  };
  const owner = await register("owner");
  const outsider = await register("outsider");
  const place = async (name: string, override: Partial<Prisma.PlaceUncheckedCreateInput> = {}) => {
    const row = await db.place.create({
      data: {
        name: `${token} ${name}`,
        slug: randomUUID(),
        address: "Fixture address not for projection",
        suggestedByUserId: owner.userId,
        latitude: 36,
        longitude: 10,
        moderationStatus: "APPROVED",
        ...override,
      },
    });
    placeIds.push(row.id);
    return row;
  };
  const event = async (placeId: string, input: Partial<Prisma.EventUncheckedCreateInput> = {}) => {
    const row = await db.event.create({
      data: {
        type: "WATCH",
        placeId,
        createdByUserId: owner.userId,
        title: "R06 Fixture",
        startsAt: future(120),
        ...input,
      },
    });
    eventIds.push(row.id);
    return row;
  };
  const pitch = await place("pitch", {
    capabilities: {
      create: { kind: "PITCH", status: "APPROVED", currency: "TND", hourlyRateMinor: 1000 },
    },
  });
  const stadium = await place("stadium", {
    capabilities: {
      create: {
        kind: "STADIUM",
        status: "APPROVED",
        reviewedByUserId: owner.userId,
        reviewedAt: new Date(),
        summary: "Moderation evidence is private",
      },
    },
  });
  const regular = await place("regular");
  return {
    call,
    register,
    owner,
    outsider,
    place,
    event,
    stadium,
    pitch,
    regular,
    token,
    communityIds,
  };
}

const member = "/api/v1/rides";
const publicApi = "/api/public/v1/rides";
const placeDestination = (placeId: string) => ({ type: "PLACE", placeId });
async function json(response: Response, status: number) {
  const result = await response.json();
  assert.equal(response.status, status, JSON.stringify(result));
  return result;
}

test("R06 real HTTP and persistence: seven active product/actor combinations and legacy isolation", async (t) => {
  const f = await fixture(t);
  const watch = await f.event(f.pitch.id);
  const cases = [
    ["offers", "MATCHDAY_RIDE", placeDestination(f.pitch.id), free, watch.id],
    ["requests", "MATCHDAY_RIDE", placeDestination(f.stadium.id), free],
    [
      "offers",
      "HOOMA_RIDE",
      placeDestination(f.regular.id),
      { type: "CASH", amountMinor: 1500, currency: "EUR", basis: "TOTAL" },
    ],
    ["requests", "HOOMA_RIDE", placeDestination(f.regular.id), free],
    ["offers", "ON_MY_WAY", custom, free],
    ["offers", "SPLIT_GAS", custom, split],
    ["requests", "REQUEST_RIDE", custom, { type: "CASH", amountMinor: 1000, currency: "TND" }],
  ] as const;
  for (const [actor, productId, destination, compensationTerms, matchEventId] of cases) {
    const fields = actor === "offers" ? offerFields() : requestFields();
    const body = {
      ...fields,
      productId,
      destination,
      compensationTerms,
      ...(matchEventId ? { matchEventId } : {}),
    };
    const created = await json(await f.call(`${member}/v2/${actor}`, f.owner, "POST", body), 201);
    assert.equal(created.trip.productId, productId);
    const row =
      actor === "offers"
        ? await db.rideOffer.findUniqueOrThrow({ where: { id: created.id } })
        : await db.rideRequest.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(row.context, null);
    assert.equal(row.productId, productId);
    assert.equal(row.matchEventId, matchEventId ?? null);
    const readback = await json(await f.call(`${publicApi}/v2/${actor}/${created.id}`), 200);
    assert.equal(readback.productId, productId);
    assert.deepEqual(readback.compensationTerms, compensationTerms);
    assert(!("matchEventId" in readback));
    assert(!("context" in readback));
    assert(!JSON.stringify(readback).includes(privateLocation.label));
    await json(await f.call(`${publicApi}/${actor}/${created.id}`), 404);
    await json(await f.call(`${member}/v2/${actor}/${created.id}/manage`, f.outsider), 403);
    const owner = await json(
      await f.call(`${member}/v2/${actor}/${created.id}/manage`, f.owner),
      200,
    );
    assert.deepEqual(
      actor === "offers" ? owner.originLocation : owner.pickupLocation,
      privateLocation,
    );
    await json(
      await f.call(`${member}/v2/${actor}/${created.id}`, f.owner, "PATCH", { note: "Roundtrip" }),
      200,
    );
    const after = await json(
      await f.call(`${member}/v2/${actor}/${created.id}/manage`, f.owner),
      200,
    );
    assert.equal(after.note, "Roundtrip");
    if (actor === "offers") assert.equal(after.waypoints.length, 1);
    await json(
      await f.call(`${member}/v2/${actor}/${created.id}`, f.outsider, "PATCH", {
        note: "Forbidden",
      }),
      409,
    );
    const page = await json(
      await f.call(`${member}/v2/mine/${actor}?product=${productId}`, f.owner),
      200,
    );
    assert(page.items.some((item: { id: string }) => item.id === created.id));
  }
  const legacy = await json(
    await f.call(`${member}/offers`, f.owner, "POST", {
      ...offerFields(),
      context: "GENERAL",
      destination: custom,
    }),
    201,
  );
  await json(await f.call(`${publicApi}/offers/${legacy.id}`), 200);
  await json(await f.call(`${publicApi}/v2/offers/${legacy.id}`), 404);
  await json(
    await f.call(`${member}/offers`, f.owner, "POST", {
      ...offerFields(),
      destination: custom,
      productId: "SPLIT_GAS",
    }),
    400,
  );
});

test("R08 HTTP creation replays a committed result and rejects changed or foreign reuse", async (t) => {
  const f = await fixture(t);
  const operationId = randomUUID();
  const body = {
    ...offerFields(),
    productId: "ON_MY_WAY",
    destination: custom,
    compensationTerms: free,
  };
  const first = await json(
    await f.call(`${member}/v2/offers`, f.owner, "POST", body, operationId),
    201,
  );
  const replay = await json(
    await f.call(`${member}/v2/offers`, f.owner, "POST", body, operationId),
    201,
  );
  assert.equal(replay.id, first.id);
  assert.equal(
    await db.rideOffer.count({
      where: { driverUserId: f.owner.userId, creationOperationId: operationId },
    }),
    1,
  );
  const conflict = await json(
    await f.call(
      `${member}/v2/offers`,
      f.owner,
      "POST",
      { ...body, note: "different normalized input" },
      operationId,
    ),
    409,
  );
  assert.equal(conflict.error.code, "RIDE_CREATION_OPERATION_REUSED");
  const foreign = await json(
    await f.call(`${member}/v2/offers`, f.outsider, "POST", body, operationId),
    201,
  );
  assert.notEqual(foreign.id, first.id);
});

test("R06 member catalogue: live ownership, stable pages, literal search, and no confidential fields", async (t) => {
  const f = await fixture(t);
  await f.place("pending", { moderationStatus: "PENDING" });
  await f.place("rejected", { moderationStatus: "REJECTED" });
  await f.place("archived", { archivedAt: new Date() });
  await f.place("invalid", { latitude: 91 });
  const unreviewed = await f.place("unreviewed", {
    capabilities: { create: { kind: "STADIUM", status: "APPROVED" } },
  });
  const url = `${member}/destinations?product=MATCHDAY_RIDE&q=${f.token}&limit=1`;
  await json(await f.call(url), 401);
  for (const extra of ["&limit=51", "&context=GENERAL", "&cursor=", "&product=HOOMA_RIDE"]) {
    await json(await f.call(`${member}/destinations?product=MATCHDAY_RIDE${extra}`, f.owner), 400);
  }
  await json(await f.call(`${member}/destinations?product=PICK_ME_UP`, f.owner), 400);
  await json(
    await f.call(`${member}/locations/search`, f.owner, "POST", {
      query: "Unreachable provider fixture",
    }),
    503,
  );
  const firstResponse = await f.call(url, f.owner);
  assert.equal(firstResponse.headers.get("cache-control"), "private, no-store");
  const first = await json(firstResponse, 200);
  assert.equal(first.items.length, 1);
  assert(first.nextCursor);
  const second = await json(await f.call(`${url}&cursor=${first.nextCursor}`, f.owner), 200);
  assert.equal(second.items.length, 1);
  assert.equal(second.nextCursor, null);
  assert.deepEqual(
    [...first.items, ...second.items].map((row) => row.placeId),
    [f.pitch.id, f.stadium.id].sort(),
  );
  assert.deepEqual(Object.keys(first.items[0]).sort(), [
    "city",
    "latitude",
    "longitude",
    "name",
    "placeId",
  ]);
  const places = await json(
    await f.call(`${member}/destinations?product=HOOMA_RIDE&q=${f.token}`, f.owner),
    200,
  );
  assert.deepEqual(
    places.items.map((row: { placeId: string }) => row.placeId),
    [f.pitch.id, f.stadium.id, f.regular.id, unreviewed.id].sort(),
  );
  await db.place.update({ where: { id: f.stadium.id }, data: { archivedAt: new Date() } });
  const remaining = await json(await f.call(url, f.owner), 200);
  assert.deepEqual(
    remaining.items.map((row: { placeId: string }) => row.placeId),
    [f.pitch.id],
  );
});

test("R06 denies invalid and stale effective product state without partial writes", async (t) => {
  const f = await fixture(t);
  const url = `${member}/v2/offers`;
  const match = {
    ...offerFields(),
    productId: "MATCHDAY_RIDE",
    destination: placeDestination(f.pitch.id),
    compensationTerms: free,
  };
  const hidden = await f.event(f.pitch.id, {
    type: "PLAY",
    createdByUserId: f.outsider.userId,
    playDetails: {
      create: { visibility: "PRIVATE", pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE" },
    },
  });
  const cancelled = await f.event(f.pitch.id, { status: "CANCELLED" });
  const mismatch = await f.event(f.stadium.id);
  await json(await f.call(url, undefined, "POST", match), 401);
  const invalid: [Record<string, unknown>, number][] = [
    [{ productId: null }, 400],
    [{ productId: "UNKNOWN" }, 400],
    [{ productId: "PICK_ME_UP" }, 400],
    [{ productId: "RIDE_SERVICE" }, 409],
    [{ productId: "REQUEST_RIDE" }, 400],
    [{ compensationTerms: split }, 400],
    [{ destination: custom }, 400],
    [{ destination: placeDestination(f.regular.id) }, 409],
    [{ context: "MATCHDAY" }, 400],
    [{ eligibilityFacts: { approved: true } }, 400],
    [{ matchEventId: hidden.id }, 403],
    [{ matchEventId: cancelled.id }, 400],
    [{ matchEventId: mismatch.id }, 409],
    [{ matchEventId: "missing" }, 400],
  ];
  for (const [override, status] of invalid)
    await json(await f.call(url, f.owner, "POST", { ...match, ...override }), status);
  assert.equal(await db.rideOffer.count({ where: { driverUserId: f.owner.userId } }), 0);
  const created = await json(await f.call(url, f.owner, "POST", match), 201);
  await json(
    await f.call(`${url}/${created.id}`, f.owner, "PATCH", { productId: "HOOMA_RIDE" }),
    400,
  );
  await json(
    await f.call(`${url}/${created.id}`, f.owner, "PATCH", {
      destination: placeDestination(f.regular.id),
      note: "Must roll back",
    }),
    409,
  );
  await db.place.update({ where: { id: f.pitch.id }, data: { archivedAt: new Date() } });
  await json(
    await f.call(`${url}/${created.id}`, f.owner, "PATCH", { note: "Stale destination" }),
    404,
  );
  const row = await db.rideOffer.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(row.note, null);
  assert.equal(row.destinationPlaceId, f.pitch.id);
});

test("R06 competing venue and Ride transactions read current facts and preserve disjoint updates", async (t) => {
  const f = await fixture(t);
  const url = `${member}/v2/offers`;
  let archiveWritten!: () => void;
  let finishArchive!: () => void;
  const ready = new Promise<void>((resolve) => {
    archiveWritten = resolve;
  });
  const hold = new Promise<void>((resolve) => {
    finishArchive = resolve;
  });
  const archiving = db.$transaction(async (tx) => {
    await tx.place.update({ where: { id: f.pitch.id }, data: { archivedAt: new Date() } });
    archiveWritten();
    await hold;
  });
  await ready;
  let response: Response;
  try {
    const creation = f.call(url, f.owner, "POST", {
      ...offerFields(),
      productId: "MATCHDAY_RIDE",
      destination: placeDestination(f.pitch.id),
      compensationTerms: free,
    });
    // Observe the actual competing row lock before releasing the archive.
    await waitForRideShareLock("Place");
    finishArchive();
    response = await creation;
  } finally {
    finishArchive();
    await archiving;
  }
  await json(response, 404);
  const created = await json(
    await f.call(url, f.owner, "POST", {
      ...offerFields(),
      productId: "ON_MY_WAY",
      destination: custom,
      compensationTerms: free,
    }),
    201,
  );
  const edits = await Promise.all([
    f.call(`${url}/${created.id}`, f.owner, "PATCH", { note: "parallel note" }),
    f.call(`${url}/${created.id}`, f.owner, "PATCH", { totalSeats: 4 }),
  ]);
  for (const edit of edits) await json(edit, 200);
  const row = await db.rideOffer.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(row.note, "parallel note");
  assert.equal(row.totalSeats, 4);
});

async function waitForRideShareLock(table: string) {
  for (let index = 0; index < 70; index++) {
    const [row] = await db.$queryRaw<{ waiting: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND query LIKE ${`%FROM "${table}"%FOR SHARE%`}
      ) AS "waiting"
    `;
    if (row?.waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  assert.fail(`Expected a competing ${table} lock`);
}

test("R06 common participation, private locations, map and Community audience stay authorized", async (t) => {
  const f = await fixture(t);
  const passenger = await f.register("passenger");
  const community = await db.community.create({
    data: {
      slug: randomUUID(),
      name: "R06 private community",
      createdByUserId: f.owner.userId,
      visibility: "PRIVATE",
      memberships: {
        create: [{ userId: f.owner.userId, role: "FOUNDER" }, { userId: passenger.userId }],
      },
    },
  });
  f.communityIds.push(community.id);
  const request = await json(
    await f.call(`${member}/v2/requests`, f.owner, "POST", {
      ...requestFields(),
      productId: "HOOMA_RIDE",
      destination: placeDestination(f.regular.id),
      compensationTerms: free,
      audience: { scope: "COMMUNITY", selection: "ONE", communityId: community.id },
    }),
    201,
  );
  const feed = `${member}/v2/communities/${community.id}/requests`;
  await json(await f.call(`${publicApi}/v2/requests/${request.id}`), 404);
  await json(await f.call(feed, f.outsider), 403);
  await json(await f.call(`${feed}/${request.id}`, f.outsider), 404);
  const communityResult = await json(await f.call(`${feed}?product=HOOMA_RIDE`, passenger), 200);
  assert.deepEqual(
    communityResult.items.map((item: { id: string }) => item.id),
    [request.id],
  );
  await json(
    await f.call(`${member}/v2/requests/${request.id}`, f.owner, "PATCH", {
      note: "Audience unchanged",
    }),
    200,
  );
  const requestOwner = await json(
    await f.call(`${member}/v2/requests/${request.id}/manage`, f.owner),
    200,
  );
  assert.equal(requestOwner.audience.communities[0].id, community.id);
  assert(!JSON.stringify(communityResult).includes(privateLocation.label));
  await db.communityMembership.update({
    where: { communityId_userId: { communityId: community.id, userId: passenger.userId } },
    data: { leftAt: new Date() },
  });
  await json(await f.call(feed, passenger), 403);
  await json(await f.call(`${member}/v2/requests/${request.id}/cancel`, f.owner, "POST"), 200);
  assert.equal(
    (await db.rideRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
    "CANCELLED",
  );

  const offer = await json(
    await f.call(`${member}/v2/offers`, f.owner, "POST", {
      ...offerFields(),
      productId: "SPLIT_GAS",
      destination: placeDestination(f.regular.id),
      compensationTerms: split,
    }),
    201,
  );
  const legacyCompatibilityPath = `${member}/offers/${offer.id}`;
  const map = await json(await f.call(`${publicApi}/offers/${offer.id}/map-location`), 200);
  assert.equal(map.latitude, 36);
  assert.equal(map.longitude, 10);
  await json(await f.call(`${legacyCompatibilityPath}/origin`, passenger), 403);
  const participation = await json(
    await f.call(`${legacyCompatibilityPath}/participations`, passenger, "POST", { seatCount: 1 }),
    201,
  );
  await json(
    await f.call(
      `${legacyCompatibilityPath}/participations/${participation.id}/accept`,
      f.outsider,
      "POST",
    ),
    403,
  );
  await json(
    await f.call(
      `${legacyCompatibilityPath}/participations/${participation.id}/accept`,
      f.owner,
      "POST",
    ),
    200,
  );
  assert.deepEqual(
    await json(await f.call(`${legacyCompatibilityPath}/origin`, passenger), 200),
    privateLocation,
  );
  await json(await f.call(`${legacyCompatibilityPath}/origin`, f.outsider), 403);
  const meeting = { label: "Confidential meeting point", latitude: 37, longitude: 11 };
  await json(
    await f.call(
      `${legacyCompatibilityPath}/participations/${participation.id}/meeting-point`,
      f.owner,
      "PUT",
      meeting,
    ),
    200,
  );
  const meetingPath = `${member}/participations/${participation.id}/meeting-point`;
  await json(await f.call(meetingPath, f.outsider), 403);
  const saved = await json(await f.call(meetingPath, passenger), 200);
  assert.equal(saved.label, meeting.label);
  const list = await json(
    await f.call(`${member}/v2/mine/participating?product=SPLIT_GAS`, passenger),
    200,
  );
  assert.deepEqual(
    list.items.map((item: { id: string }) => item.id),
    [participation.id],
  );
  assert.equal(list.items[0].offer.id, offer.id);
  assert(!JSON.stringify(list).includes(meeting.label));
  await json(await f.call(`${member}/v2/offers/${offer.id}/history`, f.outsider), 404);
  await json(await f.call(`${member}/v2/offers/${offer.id}/history`, passenger), 200);
  await json(await f.call(`${member}/v2/offers/${offer.id}/cancel`, f.owner, "POST"), 200);
  await json(await f.call(`${publicApi}/v2/offers/${offer.id}`), 404);
  await json(await f.call(`${legacyCompatibilityPath}/origin`, passenger), 403);
  assert.equal(
    (await db.rideParticipation.findUniqueOrThrow({ where: { id: participation.id } })).status,
    "CANCELLED",
  );
});

test("R06 competing moderation and Event visibility changes cannot authorize a stale write", async (t) => {
  const f = await fixture(t);
  const path = `${member}/v2/offers`;
  const created = await json(
    await f.call(path, f.owner, "POST", {
      ...offerFields(),
      productId: "MATCHDAY_RIDE",
      destination: placeDestination(f.pitch.id),
      compensationTerms: free,
    }),
    201,
  );
  async function compete(
    table: string,
    mutation: (tx: Prisma.TransactionClient) => Promise<unknown>,
    run: () => Promise<Response>,
  ) {
    let markReady!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writer = db.$transaction(async (tx) => {
      await mutation(tx);
      markReady();
      await held;
    });
    await Promise.race([writer, ready]);
    try {
      const response = run();
      await waitForRideShareLock(table);
      release();
      return await response;
    } finally {
      release();
      await writer;
    }
  }
  const capabilityResult = await compete(
    "PlaceCapability",
    (tx) =>
      tx.placeCapability.update({
        where: { placeId_kind: { placeId: f.pitch.id, kind: "PITCH" } },
        data: { status: "REJECTED" },
      }),
    () => f.call(`${path}/${created.id}`, f.owner, "PATCH", { note: "must not persist" }),
  );
  await json(capabilityResult, 409);
  assert.equal((await db.rideOffer.findUniqueOrThrow({ where: { id: created.id } })).note, null);
  const visible = await f.event(f.stadium.id, {
    type: "PLAY",
    createdByUserId: f.outsider.userId,
    playDetails: {
      create: { visibility: "OPEN", pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE" },
    },
  });
  const eventResult = await compete(
    "PlayEventDetails",
    async (tx) => {
      await tx.playEventDetails.update({
        where: { eventId: visible.id },
        data: { visibility: "PRIVATE" },
      });
    },
    () =>
      f.call(path, f.owner, "POST", {
        ...offerFields(),
        productId: "MATCHDAY_RIDE",
        destination: placeDestination(f.stadium.id),
        matchEventId: visible.id,
        compensationTerms: free,
      }),
  );
  await json(eventResult, 403);
  assert.equal(await db.rideOffer.count({ where: { matchEventId: visible.id } }), 0);

  const watch = await f.event(f.regular.id);
  const watchResult = await compete(
    "Place",
    (tx) => tx.place.update({ where: { id: f.regular.id }, data: { archivedAt: new Date() } }),
    () =>
      f.call(path, f.owner, "POST", {
        ...offerFields(),
        productId: "MATCHDAY_RIDE",
        destination: placeDestination(f.stadium.id),
        matchEventId: watch.id,
        compensationTerms: free,
      }),
  );
  const watchError = await json(watchResult, 403);
  assert.equal(watchError.error.code, "RIDE_MATCH_INACCESSIBLE");
  assert.equal(await db.rideOffer.count({ where: { matchEventId: watch.id } }), 0);
});

test("R06 WATCH match references follow Events public venue visibility, not Community membership", async (t) => {
  const f = await fixture(t);
  const eventPublicPath = "/api/public/v1/events";
  const ridePath = `${member}/v2/offers`;
  const community = await db.community.create({
    data: {
      slug: randomUUID(),
      name: "Private WATCH association fixture",
      createdByUserId: f.outsider.userId,
      visibility: "PRIVATE",
      memberships: { create: { userId: f.outsider.userId, role: "FOUNDER" } },
    },
  });
  f.communityIds.push(community.id);
  const publicWatch = await f.event(f.pitch.id, {
    communityId: community.id,
    createdByUserId: f.outsider.userId,
    watchDetails: { create: { teamOneName: "Fixture one", teamTwoName: "Fixture two" } },
  });
  const publicEvent = await json(await f.call(`${eventPublicPath}/${publicWatch.id}`), 200);
  assert.equal(publicEvent.id, publicWatch.id);
  const body = {
    ...offerFields(),
    productId: "MATCHDAY_RIDE",
    destination: placeDestination(f.pitch.id),
    matchEventId: publicWatch.id,
    compensationTerms: free,
  };
  const created = await json(await f.call(ridePath, f.owner, "POST", body), 201);
  assert.equal(created.trip.matchEventId, publicWatch.id);
  const publicRide = await json(await f.call(`${publicApi}/v2/offers/${created.id}`), 200);
  assert(!("matchEventId" in publicRide));

  const hiddenPlaces = [
    await f.place("web-hidden pending WATCH", { moderationStatus: "PENDING" }),
    await f.place("web-hidden rejected WATCH", { moderationStatus: "REJECTED" }),
    await f.place("web-hidden archived WATCH", { archivedAt: new Date() }),
  ];
  const hiddenWatch = [
    ...(await Promise.all(hiddenPlaces.map((place) => f.event(place.id)))),
    await f.event(f.regular.id, { placeId: null }),
  ];
  for (const event of hiddenWatch) {
    await json(await f.call(`${eventPublicPath}/${event.id}`), 404);
    const denied = await json(
      await f.call(ridePath, f.owner, "POST", { ...body, matchEventId: event.id }),
      403,
    );
    assert.equal(denied.error.code, "RIDE_MATCH_INACCESSIBLE");
    const rejectedPatch = await json(
      await f.call(`${ridePath}/${created.id}`, f.owner, "PATCH", {
        matchEventId: event.id,
        note: "Denied update must not persist",
      }),
      403,
    );
    assert.equal(rejectedPatch.error.code, "RIDE_MATCH_INACCESSIBLE");
  }
  const completed = await f.event(f.pitch.id, { status: "COMPLETED" });
  await json(await f.call(`${eventPublicPath}/${completed.id}`), 200);
  const notPublished = await json(
    await f.call(ridePath, f.owner, "POST", { ...body, matchEventId: completed.id }),
    400,
  );
  assert.equal(notPublished.error.code, "RIDE_MATCH_CONTEXT_INVALID");
  const persisted = await db.rideOffer.findMany({ where: { driverUserId: f.owner.userId } });
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0]?.matchEventId, publicWatch.id);
  assert.equal(persisted[0]?.note, null);
});
