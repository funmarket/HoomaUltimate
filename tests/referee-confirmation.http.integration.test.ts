import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import {
  constants,
  createHash,
  generateKeyPairSync,
  privateDecrypt,
  randomUUID,
} from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { devicePayloadDigest } from "../apps/api/src/modules/officiating/domain/device-sync.js";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { playerScoreReader } from "./helpers/player-score.js";
import { createTournamentsApi } from "../packages/frontend/src/tournaments/api.js";

async function hashCanonical(value: unknown): Promise<string> {
  const canonical = stableJson(value);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function withoutExpectedRevision(value: unknown, legacy = false): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutExpectedRevision(item, legacy));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key, item]) => key !== "expectedRevision" && (legacy || item !== undefined))
      .map(([key, item]) => [key, withoutExpectedRevision(item, legacy)]),
  );
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
}

async function clientPayloadDigest(value: unknown): Promise<string> {
  return hashCanonical(withoutExpectedRevision(value));
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the official report HTTP journey");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: randomUUID(),
});
const db = getDatabaseClient();

function recoveryIdentity() {
  const pair = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "der" },
  });
  return {
    recoveryPublicKey: pair.publicKey.toString("base64url"),
    recover(ciphertext: string) {
      return privateDecrypt(
        {
          key: pair.privateKey,
          format: "der",
          type: "pkcs8",
          padding: constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: "sha256",
        },
        Buffer.from(ciphertext, "base64url"),
      ).toString("hex");
    },
  };
}

/**
 * The full journey over real HTTP: real registration and session cookies, the real tournament and Referee Board
 * routes, the composed container (with confirmation enabled through its environment switch) and the database.
 * Nothing is stubbed; every write is read back through the API or the database.
 */
test("The Tournament whistle opens review and sealing projects official facts exactly once", async (t) => {
  const previous = process.env.OFFICIATING_CONFIRMATION_ENABLED;
  process.env.OFFICIATING_CONFIRMATION_ENABLED = "true";
  const container = createContainer(config);
  const server: Server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not bind");
  const origin = `http://127.0.0.1:${address.port}`;
  const playerScore = playerScoreReader(db, container, origin);
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const session = async (name: string) => {
    const response = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { origin: config.WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        loginUsername: `${name}${suffix}`.replace(/[^a-z0-9_]/gi, "").slice(0, 40),
        displayUsername: `${name}${suffix}`.replace(/[^a-z0-9_]/gi, "").slice(0, 40),
        displayName: `${name} member`,
        password: randomUUID(),
      }),
    });
    assert.equal(response.status, 201, `${name} registers`);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, `${name} receives a session`);
    const credential = await db.webCredential.findFirst({
      where: { loginUsername: { startsWith: name, mode: "insensitive" } },
      orderBy: { createdAt: "desc" },
      select: { userId: true },
    });
    return { cookie, userId: credential!.userId };
  };

  // The integration journey intentionally reads many endpoint-specific response shapes.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const call = async (
    method: string,
    path: string,
    as: string | null,
    body?: unknown,
  ): Promise<{ status: number; json: any; text: string }> => {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        ...(as ? { cookie: as } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const isJson = text.startsWith("{") || text.startsWith("[");
    return { status: response.status, json: isJson ? JSON.parse(text) : null, text };
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */

  const organizer = await session("orgz");
  const official = await session("offc");
  const outsider = await session("outs");
  const homeManager = await session("homem");
  const awayManager = await session("awaym");
  const home1 = await session("home1");
  const away1 = await session("away1");

  const teams = await Promise.all(
    [homeManager, awayManager].map((manager, index) =>
      db.team.create({
        data: {
          slug: `hc-${suffix}-${index}`,
          name: index === 0 ? "Carthage HC" : "Sfax HC",
          createdByUserId: manager.userId,
        },
      }),
    ),
  );
  await db.teamPlayer.createMany({
    data: [
      { teamId: teams[0]!.id, userId: home1.userId, positions: [] },
      { teamId: teams[1]!.id, userId: away1.userId, positions: [] },
    ],
  });

  // Team authority is the Teams responsibility: each manager is the team's coach, who may manage team events.
  await db.teamResponsibilityAssignment.createMany({
    data: [homeManager, awayManager].map((manager, index) => ({
      teamId: teams[index]!.id,
      userId: manager.userId,
      role: "COACH" as const,
    })),
  });

  let tournamentId: string | null = null;
  try {
    // Tournament: create, register both teams, accept, start. All through the API.
    const created = await call("POST", "/api/v1/tournaments", organizer.cookie, {
      name: `Confirm cup ${suffix}`,
      format: "FIVE_V_FIVE",
      maxTeams: 2,
      timezone: "Africa/Tunis",
    });
    assert.equal(created.status, 201);
    tournamentId = created.json.id as string;
    for (const [manager, team] of [
      [homeManager, teams[0]!],
      [awayManager, teams[1]!],
    ] as const) {
      const entry = await call(
        "POST",
        `/api/v1/tournaments/${tournamentId}/entries`,
        manager.cookie,
        {
          teamId: team.id,
        },
      );
      assert.equal(entry.status, 201, JSON.stringify(entry.json));
    }
    let detail = (await call("GET", `/api/v1/tournaments/${tournamentId}`, organizer.cookie)).json;
    for (const entry of detail.entries) {
      const decided = await call(
        "POST",
        `/api/v1/tournaments/${tournamentId}/entries/${entry.id}/decision`,
        organizer.cookie,
        { decision: "ACCEPTED" },
      );
      assert.equal(decided.status, 200);
    }
    const started = await call(
      "POST",
      `/api/v1/tournaments/${tournamentId}/start`,
      organizer.cookie,
      {},
    );
    assert.equal(started.status, 200, JSON.stringify(started.json));
    detail = (await call("GET", `/api/v1/tournaments/${tournamentId}`, organizer.cookie)).json;
    const match = detail.matches[0];
    const m = match.id as string;
    const board = `/api/v1/tournaments/${tournamentId}/matches/${m}/referee`;

    await t.test(
      "a signed-in team manager loads their tournament fixture lineup roster",
      async () => {
        assert.ok(tournamentId);
        const apiFor = (cookie: string) =>
          createTournamentsApi({
            baseUrl: origin,
            getHeaders: () => ({ cookie, origin: config.WEB_ORIGIN }),
          });
        const managerApi = apiFor(homeManager.cookie);
        const fixture = await managerApi.detail(tournamentId);
        const managedEntry = fixture.entries.find(
          (entry) =>
            (entry.id === match.homeEntryId || entry.id === match.awayEntryId) &&
            entry.canManageLineup &&
            entry.team?.id === teams[0]!.id,
        );
        assert.ok(managedEntry?.team);
        assert.deepEqual(await managerApi.teamRoster(managedEntry.team.id), {
          players: [
            {
              userId: home1.userId,
              user: { presentation: { displayName: "home1 member" } },
            },
          ],
        });
        await assert.rejects(apiFor(outsider.cookie).teamRoster(managedEntry.team.id), {
          status: 404,
          code: "TEAM_NOT_FOUND",
        });
      },
    );

    // Board: enable, appoint the official, the official accepts, lineups are frozen by each team's manager.
    let state = (
      await call("PUT", `${board}/activation`, organizer.cookie, {
        enabled: true,
        expectedRevision: 0,
      })
    ).json;
    assert.equal(
      (
        await call("POST", `${board}/appointment`, outsider.cookie, {
          mode: "APPOINT",
          officialUserId: official.userId,
          expectedRevision: state.revision,
        })
      ).status,
      403,
    );
    const refereeProfile = await db.userPresentation.findUniqueOrThrow({
      where: { userId: official.userId },
      select: { username: true },
    });
    const directoryInvite = {
      mode: "DIRECTORY",
      username: refereeProfile.username,
      expectedRevision: state.revision,
    };
    assert.equal(
      (await call("POST", `${board}/appointment`, organizer.cookie, directoryInvite)).status,
      422,
    );
    await db.user.update({
      where: { id: official.userId },
      data: { identities: { set: ["REFEREE"] } },
    });
    await db.userPresentation.update({
      where: { userId: official.userId },
      data: { refereeDirectoryOptIn: true },
    });
    assert.equal(
      (await call("POST", `${board}/appointment`, outsider.cookie, directoryInvite)).status,
      403,
    );
    const invited = await call("POST", `${board}/appointment`, organizer.cookie, directoryInvite);
    assert.equal(invited.status, 200, invited.text);
    state = invited.json;
    assert.equal(state.assignment.status, "PENDING");
    const incoming = await call("GET", "/api/v1/tournaments/referee/assignments", official.cookie);
    assert.equal(incoming.status, 200, incoming.text);
    assert.ok(
      incoming.json.items.some(
        (item: { context: { matchId?: string }; status: string }) =>
          item.context.matchId === m && item.status === "PENDING",
      ),
    );
    const privateList = await call(
      "GET",
      "/api/v1/tournaments/referee/assignments",
      outsider.cookie,
    );
    assert.equal(privateList.status, 200, privateList.text);
    assert.ok(
      !privateList.json.items.some(
        (item: { context: { matchId?: string } }) => item.context.matchId === m,
      ),
    );
    assert.equal(
      (
        await call("POST", `${board}/appointment/response`, outsider.cookie, {
          decision: "ACCEPT",
          expectedRevision: state.revision,
        })
      ).status,
      403,
    );
    const declined = await call("POST", `${board}/appointment/response`, official.cookie, {
      decision: "DECLINE",
      expectedRevision: state.revision,
    });
    assert.equal(declined.status, 200, declined.text);
    const afterDecline = await call(
      "GET",
      "/api/v1/tournaments/referee/assignments",
      official.cookie,
    );
    assert.ok(
      !afterDecline.json.items.some(
        (item: { context: { matchId?: string } }) => item.context.matchId === m,
      ),
    );
    const organizerState = await call("GET", board, organizer.cookie);
    assert.equal(organizerState.json.assignment, null);
    const reinvited = await call("POST", `${board}/appointment`, organizer.cookie, {
      ...directoryInvite,
      expectedRevision: organizerState.json.revision,
    });
    assert.equal(reinvited.status, 200, reinvited.text);
    state = reinvited.json;
    state = (
      await call("POST", `${board}/appointment/response`, official.cookie, {
        decision: "ACCEPT",
        expectedRevision: state.revision,
      })
    ).json;
    const clientClockAnchor = new Date().toISOString();
    const recovery = recoveryIdentity();
    const otherRecovery = recoveryIdentity();
    const prepareBody = {
      deviceId: randomUUID(),
      clientClockAnchor,
      recoveryPublicKey: recovery.recoveryPublicKey,
    };
    const differentDevice = {
      deviceId: randomUUID(),
      clientClockAnchor,
      recoveryPublicKey: otherRecovery.recoveryPublicKey,
    };
    const sendPreparation = (body: unknown) =>
      fetch(`${origin}${board}/recording/prepare`, {
        method: "POST",
        headers: {
          origin: config.WEB_ORIGIN,
          cookie: official.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const [prepareA, prepareB] = await Promise.all([
      sendPreparation(prepareBody),
      sendPreparation(differentDevice),
    ]);
    assert.deepEqual(
      [prepareA.status, prepareB.status].sort(),
      [200, 409],
      "fixture lock allows one simultaneous device identity to create the unresolved epoch",
    );
    const winningBody = prepareA.status === 200 ? prepareBody : differentDevice;
    const winningIdentity = prepareA.status === 200 ? recovery : otherRecovery;
    // The first successful response is deliberately discarded after the server commits the epoch.
    // The client retains only its persisted request identity and recovers the result by retrying it.
    await Promise.all([prepareA.body?.cancel(), prepareB.body?.cancel()]);
    const prepared = await call("POST", `${board}/recording/prepare`, official.cookie, winningBody);
    assert.equal(prepared.status, 200, prepared.text);
    assert.ok(prepared.json.epoch);
    assert.equal(typeof prepared.json.credentialCiphertext, "string");
    assert.equal("token" in prepared.json, false, "the API never returns a plaintext token");
    const deviceToken = winningIdentity.recover(prepared.json.credentialCiphertext);
    assert.match(deviceToken, /^[a-f0-9]{64}$/);
    const recordingRows = await db.officiatingDeviceRecording.findMany({
      where: { officiatingMatch: { tournamentMatchId: m } },
    });
    assert.equal(recordingRows.length, 1, "retry reuses the one committed epoch");
    assert.equal(recordingRows[0]!.deviceId, winningBody.deviceId);
    assert.equal(
      recordingRows[0]!.tokenDigest,
      createHash("sha256").update(deviceToken).digest("hex"),
    );
    assert.equal(recordingRows[0]!.recoveryTokenCiphertext, prepared.json.credentialCiphertext);
    assert.equal(JSON.stringify(recordingRows[0]).includes(deviceToken), false);
    const changedKeyRetry = await call("POST", `${board}/recording/prepare`, official.cookie, {
      ...winningBody,
      recoveryPublicKey: recoveryIdentity().recoveryPublicKey,
    });
    assert.equal(changedKeyRetry.status, 409, "device identity cannot change its recovery key");
    const differentIdentityRetry = await call(
      "POST",
      `${board}/recording/prepare`,
      official.cookie,
      { ...differentDevice, deviceId: randomUUID() },
    );
    assert.equal(
      differentIdentityRetry.status,
      409,
      "another device cannot take over an open epoch",
    );
    const deviceSession = { ...prepared.json, token: deviceToken };
    let deviceSequence = 0;
    const replay = async (command: {
      kind: "PERIOD" | "EVENT" | "ADDED_TIME";
      payload: Record<string, unknown>;
    }) => {
      deviceSequence++;
      return call("POST", `${board}/recording/commands`, official.cookie, {
        epoch: prepared.json.epoch,
        token: deviceSession.token,
        sequence: deviceSequence,
        idempotencyKey: `device-command-${suffix}-${deviceSequence}`,
        payloadDigest: await clientPayloadDigest(command),
        recordedAt: clientClockAnchor,
        command,
      });
    };
    const unauthorizedCommand = {
      kind: "PERIOD" as const,
      payload: { command: "KICKOFF", expectedRevision: state.revision },
    };
    const unauthorizedReplay = await call("POST", `${board}/recording/commands`, outsider.cookie, {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      sequence: 1,
      idempotencyKey: `unauthorized-device-${suffix}`,
      payloadDigest: devicePayloadDigest(unauthorizedCommand),
      recordedAt: clientClockAnchor,
      command: unauthorizedCommand,
    });
    assert.equal(unauthorizedReplay.status, 403);
    const homeLineup = `/api/v1/tournaments/${tournamentId}/matches/${m}/lineup/${match.homeEntryId}`;
    const beforeLineup = await call("GET", homeLineup, homeManager.cookie);
    assert.equal(beforeLineup.status, 200);
    assert.equal(beforeLineup.json, null);
    assert.equal((await call("GET", homeLineup, outsider.cookie)).status, 403);
    assert.equal((await call("GET", homeLineup, awayManager.cookie)).status, 403);
    const wrongFixture = `/api/v1/tournaments/${tournamentId}/matches/${randomUUID()}/lineup/${match.homeEntryId}`;
    assert.equal((await call("GET", wrongFixture, homeManager.cookie)).status, 404);
    assert.equal((await call("GET", board, official.cookie)).json.viewer.canKickoff, true);
    const freezeHome = await call(
      "PUT",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/lineup/${match.homeEntryId}`,
      homeManager.cookie,
      {
        starterUserIds: [home1.userId],
        benchUserIds: [],
      },
    );
    assert.equal(freezeHome.status, 204, freezeHome.text.slice(0, 200));
    const savedLineup = await call("GET", homeLineup, homeManager.cookie);
    assert.equal(savedLineup.status, 200);
    assert.deepEqual(savedLineup.json, { starterUserIds: [home1.userId], benchUserIds: [] });
    assert.equal((await call("GET", board, official.cookie)).json.viewer.canKickoff, true);
    const freezeAway = await call(
      "PUT",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/lineup/${match.awayEntryId}`,
      awayManager.cookie,
      {
        starterUserIds: [away1.userId],
        benchUserIds: [],
      },
    );
    assert.equal(freezeAway.status, 204);
    assert.equal((await call("GET", board, official.cookie)).json.viewer.canKickoff, true);
    const savedPrep = await call(
      "POST",
      `${board}/period`,
      official.cookie,
      preparationCommand(state.revision),
    );
    assert.equal(savedPrep.status, 200, savedPrep.text);
    state = savedPrep.json;
    assert.equal((await call("GET", board, official.cookie)).json.viewer.canKickoff, true);

    // Play: authenticated original-device replay of kickoff, one home goal, both periods and full time.
    const period = (command: string) => async (expectedRevision: number) =>
      call("POST", `${board}/period`, official.cookie, { command, expectedRevision });
    const kickoff = await replay({
      kind: "PERIOD",
      payload: { command: "KICKOFF", expectedRevision: state.revision },
    });
    assert.equal(kickoff.status, 200, kickoff.text);
    state = kickoff.json;
    const pause = await replay({
      kind: "PERIOD",
      payload: { command: "PAUSE", expectedRevision: state.revision },
    });
    assert.equal(pause.status, 200, pause.text);
    assert.equal(pause.json.clockRunning, false);
    assert.ok(pause.json.pausedAt);
    const resume = await replay({
      kind: "PERIOD",
      payload: { command: "RESUME", expectedRevision: pause.json.revision },
    });
    assert.equal(resume.status, 200, resume.text);
    assert.equal(resume.json.clockRunning, true);
    assert.equal(resume.json.pausedAt, null);
    state = resume.json;
    const addedFirst = await replay({
      kind: "ADDED_TIME",
      payload: { minutes: 4, expectedRevision: state.revision },
    });
    assert.equal(addedFirst.status, 200, addedFirst.text);
    assert.equal(addedFirst.json.announcedAddedMinutesByPeriod.firstHalf, 4);
    state = addedFirst.json;
    const goalCommand = {
      kind: "EVENT" as const,
      payload: {
        kind: "GOAL",
        commandKey: `http-goal-${suffix}`,
        side: "HOME",
        playerUserId: home1.userId,
        voidGoal: undefined,
        expectedRevision: state.revision,
      },
    };
    const legacyGoal = { ...goalCommand, payload: { ...goalCommand.payload, voidGoal: undefined } };
    const legacyRequest = {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      sequence: deviceSequence + 1,
      idempotencyKey: `device-command-${suffix}-${deviceSequence + 1}`,
      payloadDigest: devicePayloadDigest(legacyGoal),
      recordedAt: clientClockAnchor,
      command: legacyGoal,
    };
    const legacyRefusal = await call(
      "POST",
      `${board}/recording/commands`,
      official.cookie,
      legacyRequest,
    );
    assert.equal(legacyRefusal.status, 409);
    assert.equal((await call("GET", board, official.cookie)).json.score.home, 0);
    const goal = await replay(goalCommand);
    assert.equal(goal.status, 200, goal.text);
    state = goal.json;
    assert.equal(state.score.home, 1);
    const livePlayer = await call("GET", "/api/v1/officiating/records/me", home1.cookie);
    assert.equal(livePlayer.json.goals, 1);
    assert.equal(livePlayer.json.liveMatches, 1);
    assert.equal(livePlayer.json.playedMatches, 0);
    // Columns: score, goals, yellow, red, live matches.
    assert.deepEqual(await playerScore(home1.userId), [75, 1, 0, 0, 1], "counts before Full Time");
    const event = async (payload: Record<string, unknown>) => {
      const recorded = await replay({
        kind: "EVENT",
        payload: {
          commandKey: `http-event-${suffix}-${randomUUID()}`,
          side: "HOME",
          ...payload,
          expectedRevision: state.revision,
        },
      });
      assert.equal(recorded.status, 200, recorded.text);
      state = recorded.json;
    };
    const card = { kind: "CARD", foulEventId: null };
    await event({ ...card, playerUserId: null, cardKind: "RED" });
    await event({ ...card, playerUserId: home1.userId, cardKind: "YELLOW" });
    assert.deepEqual(await playerScore(home1.userId), [62, 1, 1, 0, 1]);
    await event({ ...card, side: "AWAY", playerUserId: away1.userId, cardKind: "RED" });
    assert.deepEqual(await playerScore(away1.userId), [33, 0, 0, 1, 1]);
    const goalId = state.timeline.find((entry: { kind: string }) => entry.kind === "GOAL").id;
    await event({ kind: "GOAL", playerUserId: null, correctsEventId: goalId });
    assert.deepEqual(await playerScore(home1.userId), [43, 0, 1, 0, 1], "attribution withdrawn");
    await event({ kind: "GOAL", playerUserId: home1.userId, correctsEventId: goalId });
    assert.deepEqual(await playerScore(home1.userId), [62, 1, 1, 0, 1]);
    const liveTeam = await call(
      "GET",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/team-facts`,
      organizer.cookie,
    );
    assert.equal(liveTeam.json.live, true);
    assert.ok(liveTeam.json.players.some((player: { goals: number }) => player.goals === 1));
    state = (
      await replay({
        kind: "PERIOD",
        payload: { command: "END_FIRST_PERIOD", expectedRevision: state.revision },
      })
    ).json;
    state = (
      await replay({
        kind: "PERIOD",
        payload: { command: "START_SECOND_HALF", expectedRevision: state.revision },
      })
    ).json;
    assert.equal(state.announcedAddedMinutes, 0);
    assert.equal(state.announcedAddedMinutesByPeriod.firstHalf, 4);
    const addedSecond = await replay({
      kind: "ADDED_TIME",
      payload: { minutes: 2, expectedRevision: state.revision },
    });
    assert.equal(addedSecond.status, 200, addedSecond.text);
    state = addedSecond.json;
    const reloadedTiming = await call("GET", board, official.cookie);
    assert.equal(reloadedTiming.status, 200);
    assert.deepEqual(reloadedTiming.json.announcedAddedMinutesByPeriod, {
      firstHalf: 4,
      secondHalf: 2,
      extraTimeFirstHalf: null,
      extraTimeSecondHalf: null,
    });
    const endRevision = state.revision;
    const unauthorized = await call("POST", `${board}/period`, outsider.cookie, {
      command: "FULL_TIME",
      expectedRevision: endRevision,
    });
    assert.equal(unauthorized.status, 403);
    const fullTimeCommand = {
      kind: "PERIOD" as const,
      payload: { command: "FULL_TIME", expectedRevision: endRevision },
    };
    deviceSequence++;
    const fullTimeReplay = {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      sequence: deviceSequence,
      idempotencyKey: `device-command-${suffix}-${deviceSequence}`,
      payloadDigest: devicePayloadDigest(fullTimeCommand),
      recordedAt: clientClockAnchor,
      command: fullTimeCommand,
    };
    const noReceipt = await call("POST", `${board}/recording/commands`, official.cookie, {
      ...fullTimeReplay,
      receiptOnly: true,
    });
    assert.equal(noReceipt.status, 409, noReceipt.text);
    assert.notEqual((await call("GET", board, official.cookie)).json.phase, "FULL_TIME");
    const offlineSeal = {
      kind: "PERIOD" as const,
      payload: { command: "SEAL_REPORT", expectedRevision: endRevision },
    };
    const refusedSeal = await call("POST", `${board}/recording/commands`, official.cookie, {
      ...fullTimeReplay,
      payloadDigest: devicePayloadDigest(offlineSeal),
      command: offlineSeal,
    });
    assert.equal(refusedSeal.status, 400, refusedSeal.text);
    const [ended, retry] = await Promise.all([
      call("POST", `${board}/recording/commands`, official.cookie, fullTimeReplay),
      call("POST", `${board}/recording/commands`, official.cookie, fullTimeReplay),
    ]);
    assert.equal(ended.status, 200, ended.text);
    assert.equal(retry.status, 200, retry.text);
    for (const response of [ended, retry]) {
      assert.equal(response.status, 200);
      assert.equal(response.json.phase, "FULL_TIME");
      assert.deepEqual(response.json.deviceCommandReceipt, {
        epoch: prepared.json.epoch,
        sequence: deviceSequence,
        idempotencyKey: fullTimeReplay.idempotencyKey,
        payloadDigest: fullTimeReplay.payloadDigest,
        boardRevision: ended.json.revision,
      });
      assert.equal(response.json.report.status, "SUBMITTED");
      assert.equal(response.json.score.home, 1);
      assert.equal(response.json.clockRunning, false);
    }
    assert.equal((await call("GET", board, outsider.cookie)).json.report, null);
    assert.equal(await db.tournamentConfirmedFact.count({ where: { tournamentMatchId: m } }), 0);
    const provisional = await call("GET", "/api/v1/officiating/records/me", home1.cookie);
    assert.equal(provisional.json.goals, 1);
    assert.equal(provisional.json.liveMatches, 1);
    assert.equal(provisional.json.playedMatches, 0);
    assert.deepEqual(await playerScore(home1.userId), [62, 1, 1, 0, 1]);
    const reviewTeam = await call(
      "GET",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/team-facts`,
      organizer.cookie,
    );
    assert.equal(reviewTeam.json.live, true);
    assert.ok(reviewTeam.json.players.some((player: { goals: number }) => player.goals === 1));
    const viewerTotals = await call(
      "GET",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/viewer-stats`,
      outsider.cookie,
    );
    assert.equal(viewerTotals.status, 200, viewerTotals.text);
    assert.equal(viewerTotals.json.home.goals, 1);
    assert.equal(viewerTotals.json.away.goals, 0);
    assert.equal(typeof viewerTotals.json.home.substitutions, "number");
    assert.equal("players" in viewerTotals.json, false);
    assert.equal(viewerTotals.json.live, true);
    assert.equal(
      viewerTotals.json.events.filter((event: { kind: string }) => event.kind === "GOAL").length,
      1,
    );
    for (const event of viewerTotals.json.events) {
      assert.deepEqual(Object.keys(event).sort(), [
        "cardKind",
        "clockSeconds",
        "id",
        "kind",
        "periodNumber",
        "side",
      ]);
    }
    const reviewRevision = ended.json.revision;
    const blockedSeal = await period("SEAL_REPORT")(reviewRevision);
    assert.equal(blockedSeal.status, 409);
    const ack = await call("POST", `${board}/recording/ack`, official.cookie, {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      acknowledgedSequence: deviceSequence,
      outboxRemainingCount: 0,
    });
    assert.equal(ack.status, 200, ack.text);
    assert.equal(ack.json.syncState, "SYNCED");
    const closeBody = {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      lastSequence: deviceSequence,
    };
    const dropCommittedCloseResponse = async () => {
      const committed = await call("POST", `${board}/recording/close`, official.cookie, closeBody);
      assert.equal(committed.status, 200, committed.text);
      throw new TypeError("simulated lost HTTP response after closure commit");
    };
    await assert.rejects(dropCommittedCloseResponse(), /simulated lost HTTP response/);
    const closed = await call("POST", `${board}/recording/close`, official.cookie, closeBody);
    assert.equal(closed.status, 200, closed.text);
    assert.equal(closed.json.syncState, "CLOSED");
    const persistedReceipt = closed.json.closureReceipt;
    const persistedClosure = await db.officiatingDeviceRecording.findUniqueOrThrow({
      where: { id: prepared.json.epoch },
    });
    assert.equal(persistedClosure.state, "CLOSED");
    assert.equal(persistedClosure.closureSequence, deviceSequence);
    assert.equal(persistedClosure.closureBoardRevision, persistedReceipt.boardRevision);
    const closureCount = await db.officiatingDeviceRecording.count({
      where: { id: prepared.json.epoch, state: "CLOSED" },
    });
    assert.equal(closureCount, 1);
    const ackAfterClose = await call("POST", `${board}/recording/ack`, official.cookie, {
      epoch: prepared.json.epoch,
      token: deviceSession.token,
      acknowledgedSequence: deviceSequence,
      outboxRemainingCount: 0,
    });
    assert.equal(ackAfterClose.status, 200, ackAfterClose.text);
    assert.deepEqual(ackAfterClose.json.closureReceipt, closed.json.closureReceipt);
    const wrongTokenClose = await call("POST", `${board}/recording/close`, official.cookie, {
      ...closeBody,
      token: `${deviceSession.token.slice(0, -1)}${deviceSession.token.endsWith("0") ? "1" : "0"}`,
    });
    assert.equal(wrongTokenClose.status, 403);
    const unauthorizedClose = await call(
      "POST",
      `${board}/recording/close`,
      outsider.cookie,
      closeBody,
    );
    assert.equal(unauthorizedClose.status, 403);
    const mismatchedClose = await call("POST", `${board}/recording/close`, official.cookie, {
      ...closeBody,
      lastSequence: deviceSequence + 1,
    });
    assert.equal(mismatchedClose.status, 409);
    const readClosedReceipt = await call("POST", `${board}/recording/commands`, official.cookie, {
      ...fullTimeReplay,
      receiptOnly: true,
    });
    assert.equal(readClosedReceipt.status, 200, readClosedReceipt.text);
    assert.deepEqual(readClosedReceipt.json.deviceCommandReceipt, ended.json.deviceCommandReceipt);
    assert.equal(readClosedReceipt.json.score.home, 1);
    const conflictingClosedReceipt = await call(
      "POST",
      `${board}/recording/commands`,
      official.cookie,
      {
        ...fullTimeReplay,
        idempotencyKey: `different-receipt-${suffix}`,
      },
    );
    assert.equal(conflictingClosedReceipt.status, 409);
    const furtherCommand = await call("POST", `${board}/recording/commands`, official.cookie, {
      ...fullTimeReplay,
      sequence: deviceSequence + 1,
      idempotencyKey: `post-close-${suffix}`,
    });
    assert.equal(furtherCommand.status, 409, "closed epochs reject all later commands");
    const unauthorizedSeal = await call("POST", `${board}/period`, outsider.cookie, {
      command: "SEAL_REPORT",
      expectedRevision: reviewRevision,
    });
    assert.equal(unauthorizedSeal.status, 403);
    const staleSeal = await period("SEAL_REPORT")(reviewRevision - 1);
    assert.equal(staleSeal.status, 409);
    const [sealed, sealRetry] = await Promise.all([
      period("SEAL_REPORT")(reviewRevision),
      period("SEAL_REPORT")(reviewRevision),
    ]);
    for (const response of [sealed, sealRetry]) {
      assert.equal(response.status, 200, response.text);
      assert.equal(response.json.report.status, "CONFIRMED");
    }

    for (const viewer of [official, organizer]) {
      const closed = await call("GET", board, viewer.cookie);
      assert.equal(closed.status, 200);
      assert.equal(closed.json.report.status, "CONFIRMED");
      assert.equal(closed.json.viewer.canControl, false);
      assert.equal(closed.json.viewer.canKickoff, false);
    }
    assert.equal((await call("GET", board, outsider.cookie)).json.report, null);
    const after = (await call("GET", `/api/v1/tournaments/${tournamentId}`, organizer.cookie)).json;
    const played = after.matches.find((candidate: { id: string }) => candidate.id === m);
    assert.equal(played.homeScore, 1);
    assert.equal(played.awayScore, 0);
    assert.equal(played.winnerEntryId, match.homeEntryId);
    assert.equal(played.resultSource, "OFFICIAL");
    const finalViewerTotals = await call(
      "GET",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/viewer-stats`,
      outsider.cookie,
    );
    assert.equal(finalViewerTotals.status, 200, finalViewerTotals.text);
    assert.equal(finalViewerTotals.json.live, false);
    assert.deepEqual(finalViewerTotals.json.events, viewerTotals.json.events);

    // Projection: each person reads only their own facts. The scorer sees one goal.
    const mine = await call("GET", "/api/v1/tournaments/confirmed-facts/me", home1.cookie);
    assert.equal(mine.status, 200);
    assert.equal(mine.json.items.length, 1);
    assert.equal(mine.json.items[0].goals, 1);
    assert.equal(mine.json.items[0].role, "PLAYER");
    const finalPlayer = await call("GET", "/api/v1/officiating/records/me", home1.cookie);
    assert.equal(finalPlayer.json.goals, 1);
    assert.equal(finalPlayer.json.playedMatches, 1);
    assert.equal(finalPlayer.json.liveMatches, 0);
    assert.deepEqual(await playerScore(home1.userId), [62, 1, 1, 0, 0], "sealing replaces live");
    assert.deepEqual(await playerScore(away1.userId), [33, 0, 0, 1, 0]);
    const officialFacts = await call(
      "GET",
      "/api/v1/tournaments/confirmed-facts/me",
      official.cookie,
    );
    assert.equal(officialFacts.json.items[0].role, "REFEREE");
    assert.equal(officialFacts.json.items[0].appearance, false);

    assert.equal(await db.tournamentConfirmedFact.count({ where: { tournamentMatchId: m } }), 3);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (previous === undefined) delete process.env.OFFICIATING_CONFIRMATION_ENABLED;
    else process.env.OFFICIATING_CONFIRMATION_ENABLED = previous;
    if (tournamentId) {
      await db.tournamentMatchLineup.deleteMany({ where: { match: { tournamentId } } });
      await db.tournament.delete({ where: { id: tournamentId } }).catch(() => undefined);
    }
    await db.teamPlayer.deleteMany({ where: { teamId: { in: teams.map((team) => team.id) } } });
    await db.team.deleteMany({ where: { id: { in: teams.map((team) => team.id) } } });
    await db.user.deleteMany({
      where: {
        id: {
          in: [organizer, official, outsider, homeManager, awayManager, home1, away1].map(
            (person) => person.userId,
          ),
        },
      },
    });
  }
});
