import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { devicePayloadDigest } from "../apps/api/src/modules/officiating/domain/device-sync.js";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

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

/**
 * The full journey over real HTTP: real registration and session cookies, the real tournament and Referee Board
 * routes, the composed container (with confirmation enabled through its environment switch) and the database.
 * Nothing is stubbed; every write is read back through the API or the database.
 */
test("The Tournament whistle opens review and sealing projects official facts exactly once", async () => {
  const previous = process.env.OFFICIATING_CONFIRMATION_ENABLED;
  process.env.OFFICIATING_CONFIRMATION_ENABLED = "true";
  const container = createContainer(config);
  const server: Server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not bind");
  const origin = `http://127.0.0.1:${address.port}`;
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

    // Board: enable, appoint the official, the official accepts, lineups are frozen by each team's manager.
    let state = (
      await call("PUT", `${board}/activation`, organizer.cookie, {
        enabled: true,
        expectedRevision: 0,
      })
    ).json;
    state = (
      await call("POST", `${board}/appointment`, organizer.cookie, {
        mode: "APPOINT",
        officialUserId: official.userId,
        expectedRevision: state.revision,
      })
    ).json;
    state = (
      await call("POST", `${board}/appointment/response`, official.cookie, {
        decision: "ACCEPT",
        expectedRevision: state.revision,
      })
    ).json;
    const clientClockAnchor = new Date().toISOString();
    const prepared = await call("POST", `${board}/recording/prepare`, official.cookie, {
      deviceId: randomUUID(),
      clientClockAnchor,
    });
    assert.equal(prepared.status, 200, prepared.text);
    let deviceSequence = 0;
    const replay = async (command: {
      kind: "PERIOD" | "EVENT";
      payload: Record<string, unknown>;
    }) => {
      deviceSequence++;
      return call("POST", `${board}/recording/commands`, official.cookie, {
        epoch: prepared.json.epoch,
        token: prepared.json.token,
        sequence: deviceSequence,
        idempotencyKey: `device-command-${suffix}-${deviceSequence}`,
        payloadDigest: devicePayloadDigest(command),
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
      token: prepared.json.token,
      sequence: 1,
      idempotencyKey: `unauthorized-device-${suffix}`,
      payloadDigest: devicePayloadDigest(unauthorizedCommand),
      recordedAt: clientClockAnchor,
      command: unauthorizedCommand,
    });
    assert.equal(unauthorizedReplay.status, 403);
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

    // Play: authenticated original-device replay of kickoff, one home goal, both periods and full time.
    const period = (command: string) => async (expectedRevision: number) =>
      call("POST", `${board}/period`, official.cookie, { command, expectedRevision });
    const kickoff = await replay({
      kind: "PERIOD",
      payload: { command: "KICKOFF", expectedRevision: state.revision },
    });
    assert.equal(kickoff.status, 200, kickoff.text);
    state = kickoff.json;
    const goal = await replay({
      kind: "EVENT",
      payload: {
        kind: "GOAL",
        commandKey: `http-goal-${suffix}`,
        side: "HOME",
        playerUserId: home1.userId,
        expectedRevision: state.revision,
      },
    });
    assert.equal(goal.status, 200, goal.text);
    state = goal.json;
    assert.equal(state.score.home, 1);
    const livePlayer = await call("GET", "/api/v1/officiating/records/me", home1.cookie);
    assert.equal(livePlayer.json.goals, 1);
    assert.equal(livePlayer.json.liveMatches, 1);
    assert.equal(livePlayer.json.playedMatches, 0);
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
      token: prepared.json.token,
      sequence: deviceSequence,
      idempotencyKey: `device-command-${suffix}-${deviceSequence}`,
      payloadDigest: devicePayloadDigest(fullTimeCommand),
      recordedAt: clientClockAnchor,
      command: fullTimeCommand,
    };
    const [ended, retry] = await Promise.all([
      call("POST", `${board}/recording/commands`, official.cookie, fullTimeReplay),
      call("POST", `${board}/recording/commands`, official.cookie, fullTimeReplay),
    ]);
    assert.equal(ended.status, 200, ended.text);
    assert.equal(retry.status, 200, retry.text);
    for (const response of [ended, retry]) {
      assert.equal(response.status, 200);
      assert.equal(response.json.phase, "FULL_TIME");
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
    const reviewTeam = await call(
      "GET",
      `/api/v1/tournaments/${tournamentId}/matches/${m}/team-facts`,
      organizer.cookie,
    );
    assert.equal(reviewTeam.json.live, true);
    assert.ok(reviewTeam.json.players.some((player: { goals: number }) => player.goals === 1));
    const reviewRevision = ended.json.revision;
    const blockedSeal = await period("SEAL_REPORT")(reviewRevision);
    assert.equal(blockedSeal.status, 409);
    const ack = await call("POST", `${board}/recording/ack`, official.cookie, {
      epoch: prepared.json.epoch,
      token: prepared.json.token,
      acknowledgedSequence: deviceSequence,
      outboxRemainingCount: 0,
    });
    assert.equal(ack.status, 200, ack.text);
    assert.equal(ack.json.syncState, "SYNCED");
    const closed = await call("POST", `${board}/recording/close`, official.cookie, {
      epoch: prepared.json.epoch,
      token: prepared.json.token,
      lastSequence: deviceSequence,
    });
    assert.equal(closed.status, 200, closed.text);
    assert.equal(closed.json.syncState, "CLOSED");
    const [sealed, sealRetry] = await Promise.all([
      period("SEAL_REPORT")(reviewRevision),
      period("SEAL_REPORT")(reviewRevision),
    ]);
    for (const response of [sealed, sealRetry]) {
      assert.equal(response.status, 200, response.text);
      assert.equal(response.json.report.status, "CONFIRMED");
    }

    const after = (await call("GET", `/api/v1/tournaments/${tournamentId}`, organizer.cookie)).json;
    const played = after.matches.find((candidate: { id: string }) => candidate.id === m);
    assert.equal(played.homeScore, 1);
    assert.equal(played.awayScore, 0);
    assert.equal(played.winnerEntryId, match.homeEntryId);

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
