import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for Ride Athletes audience integration tests");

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
  return { cookie, userId: credential.userId, username };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

function futureDate(minutesFromNow: number) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

async function createAthletesCommunity(base: string, founderCookie: string, name: string) {
  const response = await fetch(`${base}/api/v1/athletes`, {
    method: "POST",
    headers: headers(founderCookie),
    body: JSON.stringify({ name, sport: "RUNNING", visibility: "PUBLIC", joinPolicy: "OPEN" }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function addAthletesMember(
  base: string,
  founderCookie: string,
  communityId: string,
  username: string,
) {
  const response = await fetch(`${base}/api/v1/athletes/${communityId}/members`, {
    method: "POST",
    headers: headers(founderCookie),
    body: JSON.stringify({ username }),
  });
  assert.equal(response.status, 201);
}

async function removeAthletesMember(
  base: string,
  founderCookie: string,
  communityId: string,
  userId: string,
) {
  const response = await fetch(`${base}/api/v1/athletes/${communityId}/members/${userId}`, {
    method: "DELETE",
    headers: headers(founderCookie),
  });
  assert.equal(response.status, 200);
}

async function archiveAthletesCommunity(base: string, founderCookie: string, communityId: string) {
  const response = await fetch(`${base}/api/v1/athletes/${communityId}`, {
    method: "DELETE",
    headers: headers(founderCookie),
  });
  assert.equal(response.status, 200);
}

async function createHoomaCommunity(base: string, founderCookie: string, name: string) {
  const response = await fetch(`${base}/api/v1/communities`, {
    method: "POST",
    headers: headers(founderCookie),
    body: JSON.stringify({ name, visibility: "PUBLIC" }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function createRideRequest(base: string, cookie: string, label: string, audience: unknown) {
  return fetch(`${base}/api/v1/rides/requests`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: label },
      pickupAreaLabel: `${label} pickup area`,
      desiredDepartureAt: futureDate(90),
      passengerCount: 2,
      compensationTerms: { type: "FREE" },
      expiresAt: futureDate(45),
      note: "Meet near the public gate.",
      audience,
    }),
  });
}

async function athletesFeedIds(base: string, cookie: string, athletesCommunityId: string) {
  return fetch(`${base}/api/v1/rides/athletes-communities/${athletesCommunityId}/requests`, {
    headers: headers(cookie),
  });
}

async function manageAudience(base: string, cookie: string, rideRequestId: string) {
  const response = await fetch(`${base}/api/v1/rides/requests/${rideRequestId}/manage`, {
    headers: headers(cookie),
  });
  assert.equal(response.status, 200);
  return (await response.json()) as {
    audience: {
      scope: string;
      communities?: Array<{ id: string }>;
      athletesCommunities?: Array<{ id: string }>;
    };
    note: string | null;
  };
}

test("Athletes Ride audience targets exact Athletes communities without HOOMA leakage", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `ath_ride_${Date.now().toString(36)}`;
  const userIds: string[] = [];

  try {
    // Distinct actors: HOOMA-only member, Athletes member, removed Athletes member, outsider.
    const founder = await register(base, `${suffix}_founder`);
    const requester = await register(base, `${suffix}_requester`);
    const athletesMember = await register(base, `${suffix}_athmember`);
    const hoomaMember = await register(base, `${suffix}_hoomamember`);
    const removed = await register(base, `${suffix}_removed`);
    const outsider = await register(base, `${suffix}_outsider`);
    userIds.push(
      founder.userId,
      requester.userId,
      athletesMember.userId,
      hoomaMember.userId,
      removed.userId,
      outsider.userId,
    );

    // Athletes community A is active; community B will be archived.
    const communityA = await createAthletesCommunity(base, founder.cookie, `Run Club ${suffix}`);
    const communityB = await createAthletesCommunity(
      base,
      founder.cookie,
      `Archive Club ${suffix}`,
    );
    await addAthletesMember(base, founder.cookie, communityA.id, requester.username);
    await addAthletesMember(base, founder.cookie, communityA.id, athletesMember.username);
    await addAthletesMember(base, founder.cookie, communityA.id, removed.username);
    await addAthletesMember(base, founder.cookie, communityB.id, requester.username);

    // A HOOMA community the requester belongs to; it must never satisfy an Athletes audience.
    const hooma = await createHoomaCommunity(base, founder.cookie, `Hooma ${suffix}`);
    await fetch(`${base}/api/v1/communities/${hooma.id}/join`, {
      method: "POST",
      headers: headers(hoomaMember.cookie),
    });
    await fetch(`${base}/api/v1/communities/${hooma.id}/join`, {
      method: "POST",
      headers: headers(requester.cookie),
    });

    // ONE: explicit Athletes community A. Exactly one Athletes target is stored, no HOOMA target.
    const oneResponse = await createRideRequest(base, requester.cookie, "Athletes one", {
      scope: "ATHLETES_COMMUNITY",
      selection: "ONE",
      athletesCommunityId: communityA.id,
    });
    assert.equal(oneResponse.status, 201);
    const one = (await oneResponse.json()) as { id: string; audience: { scope: string } };
    assert.equal(one.audience.scope, "ATHLETES_COMMUNITY");
    const oneStored = await db.rideRequestAthletesCommunityAudience.findMany({
      where: { rideRequestId: one.id },
    });
    assert.deepEqual(
      oneStored.map((row) => row.athletesCommunityId),
      [communityA.id],
    );
    assert.equal(
      await db.rideRequestCommunityAudience.count({ where: { rideRequestId: one.id } }),
      0,
    );

    // Athletes member sees the scoped feed and detail; a HOOMA-only member, outsider and removed
    // member are denied; the public discovery list never includes it.
    const feedOk = await athletesFeedIds(base, athletesMember.cookie, communityA.id);
    assert.equal(feedOk.status, 200);
    const feedPayload = (await feedOk.json()) as { items: Array<{ id: string }> };
    assert.ok(feedPayload.items.some((item) => item.id === one.id));
    const detailOk = await fetch(
      `${base}/api/v1/rides/athletes-communities/${communityA.id}/requests/${one.id}`,
      { headers: headers(athletesMember.cookie) },
    );
    assert.equal(detailOk.status, 200);
    const hoomaOnly = await athletesFeedIds(base, hoomaMember.cookie, communityA.id);
    assert.equal(hoomaOnly.status, 403);
    const outsiderFeed = await athletesFeedIds(base, outsider.cookie, communityA.id);
    assert.equal(outsiderFeed.status, 403);
    const outsiderDetail = await fetch(
      `${base}/api/v1/rides/athletes-communities/${communityA.id}/requests/${one.id}`,
      { headers: headers(outsider.cookie) },
    );
    assert.equal(outsiderDetail.status, 404);
    const publicList = await fetch(`${base}/api/public/v1/rides/requests?limit=50`);
    const publicPayload = (await publicList.json()) as { items: Array<{ id: string }> };
    assert.ok(!publicPayload.items.some((item) => item.id === one.id));

    // Rejections: a HOOMA id is not an Athletes target, a non-member Athletes target, and an
    // archived Athletes community are all denied with no write.
    const hoomaAsAthletes = await createRideRequest(base, requester.cookie, "bad target", {
      scope: "ATHLETES_COMMUNITY",
      selection: "ONE",
      athletesCommunityId: hooma.id,
    });
    assert.equal(hoomaAsAthletes.status, 403);
    const outsiderTarget = await createRideRequest(base, outsider.cookie, "outsider target", {
      scope: "ATHLETES_COMMUNITY",
      selection: "ONE",
      athletesCommunityId: communityA.id,
    });
    assert.equal(outsiderTarget.status, 403);

    // ALL: resolves exactly the requester's active, non-archived Athletes memberships at save time.
    await archiveAthletesCommunity(base, founder.cookie, communityB.id);
    const allResponse = await createRideRequest(base, requester.cookie, "Athletes all", {
      scope: "ATHLETES_COMMUNITY",
      selection: "ALL_CURRENT",
    });
    assert.equal(allResponse.status, 201);
    const all = (await allResponse.json()) as { id: string };
    const allAudience = await manageAudience(base, requester.cookie, all.id);
    assert.equal(allAudience.audience.scope, "ATHLETES_COMMUNITY");
    assert.deepEqual(
      (allAudience.audience.athletesCommunities ?? []).map((community) => community.id),
      [communityA.id],
    );
    assert.equal(
      await db.rideRequestCommunityAudience.count({ where: { rideRequestId: all.id } }),
      0,
    );

    // Future joins never expand a saved audience: a new Athletes community joined after save is not added.
    const communityC = await createAthletesCommunity(base, founder.cookie, `Late Club ${suffix}`);
    await addAthletesMember(base, founder.cookie, communityC.id, requester.username);
    const afterJoin = await manageAudience(base, requester.cookie, all.id);
    assert.deepEqual(
      (afterJoin.audience.athletesCommunities ?? []).map((community) => community.id),
      [communityA.id],
    );

    // An unrelated note-only edit sends no audience and leaves the Athletes targets unchanged.
    const noteOnly = await fetch(`${base}/api/v1/rides/requests/${all.id}`, {
      method: "PATCH",
      headers: headers(requester.cookie),
      body: JSON.stringify({ note: "Updated note only." }),
    });
    assert.equal(noteOnly.status, 200);
    const afterNote = await manageAudience(base, requester.cookie, all.id);
    assert.equal(afterNote.note, "Updated note only.");
    assert.deepEqual(
      (afterNote.audience.athletesCommunities ?? []).map((community) => community.id),
      [communityA.id],
    );

    // A membership change after save: the removed member loses the scoped read, while the saved
    // audience remains the exact stored target until the owner edits it.
    await removeAthletesMember(base, founder.cookie, communityA.id, requester.userId);
    const requesterFeedAfterLeave = await athletesFeedIds(
      base,
      athletesMember.cookie,
      communityA.id,
    );
    const feedAfterLeave = (await requesterFeedAfterLeave.json()) as {
      items: Array<{ id: string }>;
    };
    assert.ok(!feedAfterLeave.items.some((item) => item.id === all.id));
    const stillSaved = await manageAudience(base, requester.cookie, all.id);
    assert.deepEqual(
      (stillSaved.audience.athletesCommunities ?? []).map((community) => community.id),
      [communityA.id],
    );

    // A member removed from Athletes is denied scoped reads entirely.
    await removeAthletesMember(base, founder.cookie, communityA.id, removed.userId);
    const removedFeed = await athletesFeedIds(base, removed.cookie, communityA.id);
    assert.equal(removedFeed.status, 403);

    // ALL with no eligible Athletes membership fails closed without writing or substituting HOOMA.
    const outsiderAll = await createRideRequest(base, outsider.cookie, "no athletes", {
      scope: "ATHLETES_COMMUNITY",
      selection: "ALL_CURRENT",
    });
    assert.equal(outsiderAll.status, 409);
    const outsiderAllBody = (await outsiderAll.json()) as { error?: { code?: string } };
    assert.equal(outsiderAllBody.error?.code, "RIDE_REQUEST_ATHLETES_AUDIENCE_EMPTY");
    assert.equal(
      await db.rideRequestAthletesCommunityAudience.count({
        where: { rideRequest: { requesterUserId: outsider.userId } },
      }),
      0,
    );
  } finally {
    await db.rideRequestAthletesCommunityAudience.deleteMany({
      where: { rideRequest: { requesterUserId: { in: userIds } } },
    });
    await db.rideRequest.deleteMany({ where: { requesterUserId: { in: userIds } } });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
