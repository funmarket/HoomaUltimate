import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for Formation integrity integration tests");
}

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

function formationSlots(playerA: string, playerB: string) {
  return [
    ...Array.from({ length: 5 }, (_, index) => ({
      userId: index === 0 ? playerA : null,
      team: "A",
      position: index === 0 ? "GK" : "ANY",
      label: `A${index + 1}`,
      x: 15 + index * 15,
      y: 80 - index * 12,
    })),
    ...Array.from({ length: 5 }, (_, index) => ({
      userId: index === 0 ? playerB : null,
      team: "B",
      position: index === 0 ? "GK" : "ANY",
      label: `B${index + 1}`,
      x: 15 + index * 15,
      y: 20 + index * 12,
    })),
  ];
}

async function errorCode(response: Response) {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code;
}

test("Formation preserves Event-owned integrity", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "formation_founder");
    const coach = await register(base, "formation_coach");
    const playerA = await register(base, "formation_player_a");
    const playerB = await register(base, "formation_player_b");
    const outsider = await register(base, "formation_outsider");

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ name: "Formation Integrity" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    await db.communityMembership.create({
      data: { communityId: community.id, userId: coach.userId, role: "COACH" },
    });

    const eventResponse = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        communityId: community.id,
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Private Five",
        startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        entryFeeMinor: 0,
        play: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
          visibility: "PRIVATE",
        },
      }),
    });
    assert.equal(eventResponse.status, 201);
    const event = (await eventResponse.json()) as { id: string };

    await db.eventRsvp.createMany({
      data: [
        { eventId: event.id, userId: playerA.userId, status: "CONFIRMED" },
        { eventId: event.id, userId: playerB.userId, status: "CONFIRMED" },
      ],
    });

    const slots = formationSlots(playerA.userId, playerB.userId);
    const draftPayload = {
      name: "Draft five",
      format: "FIVE_V_FIVE",
      published: false,
      slots,
    };

    const outsiderCreate = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(outsider.cookie),
      body: JSON.stringify(draftPayload),
    });
    assert.equal(outsiderCreate.status, 403);
    assert.equal(await errorCode(outsiderCreate), "EVENT_MANAGE_FORBIDDEN");

    const wrongFormat = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ ...draftPayload, format: "SIX_V_SIX" }),
    });
    assert.equal(wrongFormat.status, 409);
    assert.equal(await errorCode(wrongFormat), "EVENT_FORMATION_FORMAT_MISMATCH");

    const wrongSlotCount = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ ...draftPayload, slots: slots.slice(0, 9) }),
    });
    assert.equal(wrongSlotCount.status, 400);
    assert.equal(await errorCode(wrongSlotCount), "EVENT_FORMATION_INVALID_SLOT_COUNT");

    const draftResponse = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify(draftPayload),
    });
    assert.equal(draftResponse.status, 201);

    const coachView = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      headers: { cookie: coach.cookie },
    });
    assert.equal(coachView.status, 200);
    const coachFormations = (await coachView.json()) as {
      name: string;
      published: boolean;
    }[];
    assert.deepEqual(
      coachFormations.map((formation) => formation.name),
      ["Draft five"],
    );
    assert.equal(coachFormations[0]?.published, false);

    const participantDraftView = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      headers: { cookie: playerA.cookie },
    });
    assert.equal(participantDraftView.status, 200);
    assert.deepEqual(await participantDraftView.json(), []);

    const outsiderView = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      headers: { cookie: outsider.cookie },
    });
    assert.equal(outsiderView.status, 403);
    assert.equal(await errorCode(outsiderView), "EVENT_MEMBER_CONTENT_FORBIDDEN");

    const publishedResponse = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ ...draftPayload, name: "Published five", published: true }),
    });
    assert.equal(publishedResponse.status, 201);

    const participantPublishedView = await fetch(`${base}/api/v1/events/${event.id}/formations`, {
      headers: { cookie: playerA.cookie },
    });
    assert.equal(participantPublishedView.status, 200);
    const participantFormations = (await participantPublishedView.json()) as {
      name: string;
      published: boolean;
    }[];
    assert.deepEqual(
      participantFormations.map((formation) => formation.name),
      ["Published five"],
    );
    assert.equal(participantFormations[0]?.published, true);

    const cancel = await fetch(`${base}/api/v1/events/${event.id}/rsvp`, {
      method: "DELETE",
      headers: headers(playerA.cookie),
    });
    assert.equal(cancel.status, 200);

    const cancelledRsvp = await db.eventRsvp.findUniqueOrThrow({
      where: { eventId_userId: { eventId: event.id, userId: playerA.userId } },
      select: { status: true },
    });
    assert.equal(cancelledRsvp.status, "CANCELLED");

    const cancelledPlayerSlots = await db.formationSlot.count({
      where: { userId: playerA.userId, formation: { eventId: event.id } },
    });
    assert.equal(cancelledPlayerSlots, 0);

    const otherPlayerSlots = await db.formationSlot.count({
      where: { userId: playerB.userId, formation: { eventId: event.id } },
    });
    assert.equal(otherPlayerSlots, 2);

    const storedFormations = await db.formation.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: "asc" },
      include: { slots: true },
    });
    assert.equal(storedFormations.length, 2);
    assert.deepEqual(
      storedFormations.map((formation) => formation.format),
      ["FIVE_V_FIVE", "FIVE_V_FIVE"],
    );
    assert.deepEqual(
      storedFormations.map((formation) => formation.slots.length),
      [10, 10],
    );
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await resetDatabase();
  }
});

function keeperA(lineup: { slots: { team: string; position: string }[] }) {
  return lineup.slots.find((slot) => slot.team === "A" && slot.position === "GK");
}

test("lineup is readable by whoever can open the game", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "lineup_founder");
    const playerA = await register(base, "lineup_player_a");
    const playerB = await register(base, "lineup_player_b");
    const outsider = await register(base, "lineup_outsider");

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({ name: "Lineup Read" }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    const createPlay = async (title: string, visibility: "OPEN" | "PRIVATE") => {
      const response = await fetch(`${base}/api/v1/events`, {
        method: "POST",
        headers: headers(founder.cookie),
        body: JSON.stringify({
          communityId: community.id,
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
      return ((await response.json()) as { id: string }).id;
    };
    const openId = await createPlay("Open Five", "OPEN");
    const privateId = await createPlay("Closed Five", "PRIVATE");

    await db.eventRsvp.createMany({
      data: [
        { eventId: openId, userId: playerA.userId, status: "CONFIRMED" },
        { eventId: openId, userId: playerB.userId, status: "CONFIRMED" },
      ],
    });

    const publishedSlots = formationSlots(playerA.userId, playerB.userId);
    const publish = await fetch(`${base}/api/v1/events/${openId}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        name: "Published five",
        format: "FIVE_V_FIVE",
        published: true,
        slots: publishedSlots,
      }),
    });
    assert.equal(publish.status, 201);
    // A newer draft must not reach anyone but the organizer.
    const draft = await fetch(`${base}/api/v1/events/${openId}/formations`, {
      method: "POST",
      headers: headers(founder.cookie),
      body: JSON.stringify({
        name: "Draft five",
        format: "FIVE_V_FIVE",
        published: false,
        slots: publishedSlots.map((slot) => ({ ...slot, label: `Draft ${slot.label}` })),
      }),
    });
    assert.equal(draft.status, 201);

    // Saving the same lineup again, even twice at once, creates no new record; a change does.
    const save = async (name: string, published: boolean, labelPrefix = "") => {
      const response = await fetch(`${base}/api/v1/events/${openId}/formations`, {
        method: "POST",
        headers: headers(founder.cookie),
        body: JSON.stringify({
          name,
          format: "FIVE_V_FIVE",
          published,
          slots: publishedSlots
            .map((slot) => ({ ...slot, label: `${labelPrefix}${slot.label}` }))
            .reverse(),
        }),
      });
      assert.equal(response.status, 201);
      return ((await response.json()) as { id: string }).id;
    };
    const count = () => db.formation.count({ where: { eventId: openId } });
    const draftId = ((await draft.json()) as { id: string }).id;
    assert.equal(await save("Draft five", false, "Draft "), draftId);
    assert.equal(await count(), 2);
    const twice = await Promise.all([
      save("Draft six", false, "Draft "),
      save("Draft six", false, "Draft "),
    ]);
    assert.equal(twice[0], twice[1]);
    assert.equal(await count(), 3);

    const lineupOf = (eventId: string, cookie?: string) =>
      fetch(`${base}/api/v1/events/${eventId}/lineup`, {
        headers: cookie ? { cookie } : {},
      });
    const body = async (response: Response) =>
      (await response.json()) as {
        name: string;
        published: boolean;
        format: string;
        slots: { team: string; position: string; label: string; userId: string | null }[];
        players: { userId: string }[];
        editableTeams: string[];
      };

    const anonymous = await lineupOf(openId);
    assert.equal(anonymous.status, 401);

    // The builder pairs the lineup with the signed-in match read; the public read never serves Play.
    assert.equal((await fetch(`${base}/api/public/v1/events/${openId}`)).status, 404);
    for (const [eventId, viewer, expected] of [
      [openId, founder, 200],
      [openId, outsider, 200],
      [privateId, founder, 200],
      [privateId, outsider, 404],
    ] as const) {
      const match = await fetch(`${base}/api/v1/play/matches/${eventId}`, {
        headers: { cookie: viewer.cookie },
      });
      assert.equal(match.status, expected);
      assert.equal((await lineupOf(eventId, viewer.cookie)).status, expected);
      if (expected !== 200) continue;
      const read = (await match.json()) as { type: string; playDetails: { format: string } };
      assert.equal(read.type, "PLAY");
      assert.equal(read.playDetails.format, "FIVE_V_FIVE");
    }

    const playerView = await lineupOf(openId, playerA.cookie);
    assert.equal(playerView.status, 200);
    const playerLineup = await body(playerView);
    assert.equal(playerLineup.format, "FIVE_V_FIVE");
    assert.equal(playerLineup.slots.length, 10);
    assert.equal(keeperA(playerLineup)?.label, "A1");
    assert.equal(keeperA(playerLineup)?.userId, playerA.userId);
    // The organizer is a confirmed player too (ADR-090), so the roster is a superset.
    const rosterIds = playerLineup.players.map((player) => player.userId);
    assert.ok(rosterIds.includes(playerA.userId));
    assert.ok(rosterIds.includes(playerB.userId));
    assert.deepEqual(playerLineup.editableTeams, []);

    const outsiderView = await lineupOf(openId, outsider.cookie);
    assert.equal(outsiderView.status, 200);
    assert.deepEqual((await body(outsiderView)).editableTeams, []);

    const organizerView = await lineupOf(openId, founder.cookie);
    assert.equal(organizerView.status, 200);
    const organizerLineup = await body(organizerView);
    assert.equal(keeperA(organizerLineup)?.label, "Draft A1");
    assert.deepEqual(organizerLineup.editableTeams, ["A", "B"]);

    // Name, publish state and slots always describe one record, also after a save elsewhere.
    const resave = async () => {
      const current = await body(await lineupOf(openId, founder.cookie));
      const before = await count();
      const response = await fetch(`${base}/api/v1/events/${openId}/formations`, {
        method: "POST",
        headers: headers(founder.cookie),
        body: JSON.stringify({
          name: current.name,
          format: current.format,
          published: current.published,
          slots: current.slots,
        }),
      });
      assert.equal(response.status, 201);
      assert.equal(await count(), before, "an unchanged save after reload adds nothing");
      return [current.name, current.published, keeperA(current)?.label];
    };
    const viewerSees = async () => {
      const seen = await body(await lineupOf(openId, outsider.cookie));
      return [seen.name, seen.published, keeperA(seen)?.label];
    };
    assert.deepEqual(await resave(), ["Draft six", false, "Draft A1"]);
    assert.deepEqual(await viewerSees(), ["Published five", true, "A1"]);
    await save("Other tab", true, "Tab ");
    assert.deepEqual(await resave(), ["Other tab", true, "Tab A1"]);
    assert.deepEqual(await viewerSees(), ["Other tab", true, "Tab A1"]);
    await save("Later draft", false, "Draft ");
    assert.deepEqual(await resave(), ["Later draft", false, "Draft A1"]);
    assert.deepEqual(await viewerSees(), ["Other tab", true, "Tab A1"]);

    const hidden = await lineupOf(privateId, outsider.cookie);
    assert.equal(hidden.status, 404);
    assert.equal(await errorCode(hidden), "EVENT_NOT_FOUND");

    const cancel = await fetch(`${base}/api/v1/events/${openId}/rsvp`, {
      method: "DELETE",
      headers: headers(playerA.cookie),
    });
    assert.equal(cancel.status, 200);

    const afterCancel = await body(await lineupOf(openId, playerB.cookie));
    assert.equal(keeperA(afterCancel)?.userId, null);
    assert.ok(!afterCancel.players.some((player) => player.userId === playerA.userId));
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await resetDatabase();
  }
});

test("the organizer's lineup manager edits both teams, and never overwrites a newer save", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const organizer = await register(base, "manager_organizer");
    const ana = await register(base, "manager_ana");
    const bilel = await register(base, "manager_bilel");
    const waiting = await register(base, "manager_waiting");
    const outsider = await register(base, "manager_outsider");

    const created = await fetch(`${base}/api/v1/events`, {
      method: "POST",
      headers: headers(organizer.cookie),
      body: JSON.stringify({
        type: "PLAY",
        address: "1 Test Street, Tunis",
        title: "Managed Five",
        startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
        timezone: "Africa/Tunis",
        entryFeeMinor: 0,
        play: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
          visibility: "PRIVATE",
        },
      }),
    });
    assert.equal(created.status, 201);
    const eventId = ((await created.json()) as { id: string }).id;
    await db.eventRsvp.createMany({
      data: [
        { eventId, userId: ana.userId, status: "CONFIRMED" },
        { eventId, userId: bilel.userId, status: "CONFIRMED" },
        { eventId, userId: waiting.userId, status: "WAITLISTED", waitlistSequence: 1n },
      ],
    });

    type Lineup = {
      recordId: string | null;
      published: boolean;
      name: string;
      editableTeams: string[];
      players: { userId: string }[];
      lineupManager: { userId: string | null; candidateIds: string[] } | null;
    };
    const api = (path: string, cookie: string, method = "GET", body?: unknown) =>
      fetch(`${base}/api/v1/events/${eventId}${path}`, {
        method,
        headers: headers(cookie),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const read = async (cookie: string) => {
      const response = await api("/lineup", cookie);
      assert.equal(response.status, 200);
      return (await response.json()) as Lineup;
    };
    const slots = formationSlots(ana.userId, bilel.userId);
    const swapped = formationSlots(bilel.userId, ana.userId);
    const payload = (name: string, extra: Record<string, unknown> = {}) => ({
      name,
      format: "FIVE_V_FIVE",
      published: false,
      slots,
      ...extra,
    });
    const save = (cookie: string, name: string, extra?: Record<string, unknown>) =>
      api("/formations", cookie, "POST", payload(name, extra));
    const saved = async (response: Response) => {
      assert.equal(response.status, 201);
      return ((await response.json()) as { id: string }).id;
    };
    const refused = async (response: Response, status: number, code: string) => {
      assert.equal(response.status, status);
      assert.equal(await errorCode(response), code);
    };
    const forbidden = (response: Response) => refused(response, 403, "EVENT_MANAGE_FORBIDDEN");
    const appoint = (cookie: string, userId: string) =>
      api("/lineup-manager", cookie, "PUT", { userId });
    const count = () => db.formation.count({ where: { eventId } });

    const published = await saved(await save(organizer.cookie, "Published", { published: true }));

    // Only the organizer appoints, and only a joined player.
    await forbidden(await appoint(ana.cookie, ana.userId));
    for (const userId of [waiting.userId, outsider.userId, organizer.userId])
      await refused(
        await appoint(organizer.cookie, userId),
        400,
        "EVENT_LINEUP_MANAGER_INELIGIBLE",
      );
    assert.equal((await appoint(organizer.cookie, ana.userId)).status, 200);
    assert.equal(await count(), 1, "appointing publishes nothing");

    const organizerRead = await read(organizer.cookie);
    assert.equal(organizerRead.lineupManager?.userId, ana.userId);
    assert.deepEqual(
      [...(organizerRead.lineupManager?.candidateIds ?? [])].sort(),
      [ana.userId, bilel.userId].sort(),
    );
    const managerRead = await read(ana.cookie);
    assert.deepEqual(managerRead.editableTeams, ["A", "B"]);
    assert.equal(managerRead.lineupManager, null);
    assert.deepEqual(managerRead.players, organizerRead.players, "one shared pool");
    assert.equal(managerRead.recordId, published);

    for (const viewer of [bilel, waiting]) {
      assert.deepEqual((await read(viewer.cookie)).editableTeams, []);
      await forbidden(await save(viewer.cookie, "Nope", { baseRecordId: published }));
    }
    assert.equal((await api("/lineup", outsider.cookie)).status, 404);
    await forbidden(await save(outsider.cookie, "Nope", { baseRecordId: published }));

    // The manager moves players across both teams; the draft stays a draft.
    const managerDraft = await saved(
      await save(ana.cookie, "Ana draft", { slots: swapped, baseRecordId: published }),
    );
    assert.equal((await read(organizer.cookie)).recordId, managerDraft);
    assert.equal((await read(bilel.cookie)).recordId, published);
    await refused(
      await save(ana.cookie, "Twice", {
        slots: formationSlots(ana.userId, ana.userId),
        baseRecordId: managerDraft,
      }),
      400,
      "EVENT_FORMATION_DUPLICATE_PLAYER",
    );

    // A changed save from an older screen is refused; an identical repeat stays harmless.
    const stale = "EVENT_FORMATION_STALE";
    await refused(await save(organizer.cookie, "Old", { baseRecordId: published }), 409, stale);
    await refused(await save(organizer.cookie, "No base"), 409, stale);
    await refused(await save(ana.cookie, "No base"), 409, stale);
    assert.equal(
      await saved(await save(ana.cookie, "Ana draft", { slots: swapped, baseRecordId: published })),
      managerDraft,
    );
    assert.equal(await count(), 2);
    const race = await Promise.all([
      save(organizer.cookie, "Organizer wins?", { baseRecordId: managerDraft }),
      save(ana.cookie, "Manager wins?", { baseRecordId: managerDraft }),
    ]);
    assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
    assert.equal(await count(), 3);

    // Replaced, removed, no-show, cancelled RSVP: the open tab can no longer save.
    const current = async () => (await read(organizer.cookie)).recordId;
    const blocked = async (cookie: string) => {
      await forbidden(await save(cookie, "After", { baseRecordId: await current() }));
      assert.deepEqual((await read(cookie)).editableTeams, []);
    };
    assert.equal((await appoint(organizer.cookie, bilel.userId)).status, 200);
    await blocked(ana.cookie);
    await forbidden(await api("/lineup-manager", bilel.cookie, "DELETE"));
    assert.equal((await api("/lineup-manager", organizer.cookie, "DELETE")).status, 200);
    await blocked(bilel.cookie);

    await appoint(organizer.cookie, bilel.userId);
    const bilelRsvp = { eventId_userId: { eventId, userId: bilel.userId } };
    await db.eventRsvp.update({ where: bilelRsvp, data: { status: "NO_SHOW" } });
    // A no-show also loses the private game itself (404 on the read), so only the save is left to try.
    await forbidden(await save(bilel.cookie, "No show", { baseRecordId: await current() }));
    assert.equal((await api("/lineup", bilel.cookie)).status, 404);
    await db.eventRsvp.update({ where: bilelRsvp, data: { status: "CONFIRMED" } });

    await appoint(organizer.cookie, ana.userId);
    assert.equal((await api("/rsvp", ana.cookie, "DELETE")).status, 200);
    assert.equal((await read(organizer.cookie)).lineupManager?.userId, null);
    await db.eventRsvp.update({
      where: { eventId_userId: { eventId, userId: ana.userId } },
      data: { status: "CONFIRMED" },
    });
    await forbidden(await save(ana.cookie, "Rejoined", { baseRecordId: await current() }));

    await appoint(organizer.cookie, ana.userId);
    await db.event.update({ where: { id: eventId }, data: { status: "CANCELLED" } });
    await forbidden(await save(ana.cookie, "Cancelled game", { baseRecordId: managerDraft }));
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await resetDatabase();
  }
});
