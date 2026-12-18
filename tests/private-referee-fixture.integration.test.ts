import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import { constants, generateKeyPairSync, privateDecrypt, randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { loadApiConfig } from "@hooma/config";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import {
  privateRefereeFixtureCreateSchema,
  type OfficiatingDeviceReplay,
} from "@hooma/contracts/officiating";
import { privateRefereeBoard } from "../apps/api/src/bootstrap/private-referee-board.js";
import { devicePayloadDigest } from "../apps/api/src/modules/officiating/domain/device-sync.js";

if (!process.env.DATABASE_URL)
  throw new Error("DATABASE_URL is required for private fixture integration");
const db = getDatabaseClient();

test("private referee can snapshot public Teams per side without importing rosters or results", async () => {
  const owner = await db.user.create({ data: { identities: ["REFEREE"] } });
  const archived = "Archived private fixture side";
  const homeName = "HOOMA Home Snapshot";
  const awayName = "HOOMA Away Snapshot";
  const crest = "https://example.com/test-home-crest.webp";
  const fixturesCreated: string[] = [];
  try {
    await db.userPresentation.create({
      data: {
        userId: owner.id,
        username: `private-${randomUUID().slice(0, 12)}`,
        displayName: "Test referee",
      },
    });
    const [home, away, stale] = await Promise.all(
      [homeName, awayName, archived].map((name) =>
        db.team.create({
          data: {
            slug: randomUUID(),
            name,
            createdByUserId: owner.id,
            ...(name === homeName && { badgeUrl: crest }),
            ...(name === archived && { status: "ARCHIVED" }),
          },
        }),
      ),
    );
    await db.teamPlayer.create({
      data: { teamId: home!.id, userId: owner.id, positions: [] },
    });
    const { fixtures, service } = privateRefereeBoard(db);
    const before = {
      users: await db.user.count(),
      roster: await db.teamPlayer.count(),
      teamGames: await db.teamGame.count(),
      tournamentMatches: await db.tournamentMatch.count(),
    };
    const common = {
      rosterMode: "TEAM_ONLY",
      home: [],
      away: [],
      consentAttested: true,
    };
    const parsed = privateRefereeFixtureCreateSchema.parse({
      ...common,
      homeTeamId: home!.id,
      awayTeamId: away!.id,
    });
    assert.equal(
      privateRefereeFixtureCreateSchema.safeParse({
        ...common,
        homeTeamId: home!.id,
        homeName: "Spoofed",
        awayName: "External",
      }).success,
      false,
    );
    assert.equal(
      privateRefereeFixtureCreateSchema.safeParse({
        ...common,
        homeTeamId: home!.id,
        awayTeamId: home!.id,
      }).success,
      true,
    );
    await assert.rejects(
      fixtures.create(
        owner.id,
        privateRefereeFixtureCreateSchema.parse({
          ...common,
          homeTeamId: stale!.id,
          awayName: "External",
        }),
      ),
      { code: "OFFICIATING_NOT_READY" },
    );
    const both = await fixtures.create(owner.id, parsed);
    fixturesCreated.push(both.id);
    const mixed = await fixtures.create(
      owner.id,
      privateRefereeFixtureCreateSchema.parse({
        ...common,
        homeName: "External Home",
        awayTeamId: away!.id,
      }),
    );
    fixturesCreated.push(mixed.id);
    const external = await fixtures.create(
      owner.id,
      privateRefereeFixtureCreateSchema.parse({
        ...common,
        homeName: "External Home",
        awayName: "External Away",
      }),
    );
    fixturesCreated.push(external.id);
    const scrimmage = await fixtures.create(
      owner.id,
      privateRefereeFixtureCreateSchema.parse({
        ...common,
        homeTeamId: home!.id,
        awayTeamId: home!.id,
      }),
    );
    fixturesCreated.push(scrimmage.id);
    await db.team.update({
      where: { id: home!.id },
      data: { name: "Changed after fixture creation", badgeUrl: null },
    });
    const state = await service.state(owner.id, both.id, both.id);
    assert.deepEqual(state.fixture.home, { name: homeName, entryId: "HOME", badgeUrl: crest });
    assert.equal(state.fixture.away.name, awayName);
    assert.deepEqual(state.lineup.home.players, []);
    assert.deepEqual(state.lineup.away.players, []);
    assert.equal(state.teamGameId, undefined);
    assert.equal(state.tournamentMatchId, null);
    const mixedState = await service.state(owner.id, mixed.id, mixed.id);
    assert.equal(mixedState.fixture.home.name, "External Home");
    assert.equal(mixedState.fixture.away.name, awayName);
    const externalState = await service.state(owner.id, external.id, external.id);
    assert.equal(externalState.fixture.away.name, "External Away");
    const internalState = await service.state(owner.id, scrimmage.id, scrimmage.id);
    assert.equal(internalState.fixture.home.name, homeName);
    assert.equal(internalState.fixture.away.name, homeName);
    assert.notEqual(internalState.fixture.home.entryId, internalState.fixture.away.entryId);
    const shared = await service.privateFixtureShare(owner.id, both.shareToken);
    assert.equal(shared.access, "FULL");
    assert.equal(shared.homeBadgeUrl, crest);
    assert.equal(shared.homeName, homeName);
    const guest = await service.privateFixtureShare(null, both.shareToken);
    assert.equal(guest.homeName, homeName);
    assert.equal("homeBadgeUrl" in guest, false);
    assert.equal(await db.user.count(), before.users);
    assert.equal(await db.teamPlayer.count(), before.roster);
    assert.equal(await db.teamGame.count(), before.teamGames);
    assert.equal(await db.tournamentMatch.count(), before.tournamentMatches);
  } finally {
    await db.officiatingAssignment.deleteMany({
      where: { officiatingMatch: { privateFixtureId: { in: fixturesCreated } } },
    });
    await db.officiatingMatch.deleteMany({
      where: { privateFixtureId: { in: fixturesCreated } },
    });
    await db.officiatingPrivateFixture.deleteMany({ where: { id: { in: fixturesCreated } } });
    await db.team.deleteMany({ where: { createdByUserId: owner.id } });
    await db.userPresentation.deleteMany({ where: { userId: owner.id } });
    await db.user.delete({ where: { id: owner.id } });
  }
});

test("private fixture: canonical report, shared read projections, owner-only writes and anonymization", async () => {
  const owner = await db.user.create({ data: { identities: ["REFEREE"] } });
  const outsider = await db.user.create({ data: {} });
  await db.userPresentation.create({
    data: {
      userId: owner.id,
      username: `private-${randomUUID().slice(0, 12)}`,
      displayName: "Test referee",
    },
  });
  const registeredUsername = `private-${randomUUID().slice(0, 12)}`;
  await db.userPresentation.create({
    data: {
      userId: outsider.id,
      username: registeredUsername,
      displayName: "Private profile name",
    },
  });
  let now = new Date("2026-12-16T18:00:00Z");
  const advance = (seconds: number) => {
    now = new Date(now.getTime() + seconds * 1000);
  };
  const { fixtures, service } = privateRefereeBoard(db, () => now);
  const input = {
    homeName: "Home external",
    awayName: "Away external",
    consentAttested: true as const,
    home: [
      { nickname: "Player Name", number: 10, role: "STARTER" as const },
      { nickname: "Home numbered", role: "STARTER" as const },
      { nickname: "Registered bench", number: 21, role: "BENCH" as const, registeredUsername },
    ],
    away: [
      { nickname: "Away numbered one", role: "STARTER" as const },
      { nickname: "Away numbered two", role: "STARTER" as const },
    ],
  };
  const usersBefore = await db.user.count();
  const presentationsBefore = await db.userPresentation.count();
  const teamPlayersBefore = await db.teamPlayer.count();
  await assert.rejects(fixtures.create(outsider.id, input), {
    code: "OFFICIATING_FORBIDDEN",
  });
  const { id, shareToken } = await fixtures.create(owner.id, input);
  try {
    // Exercise existing numbered display labels through consent withdrawal, not incomplete lineups.
    for (const player of await db.officiatingPrivateParticipant.findMany({
      where: {
        fixtureId: id,
        nickname: { in: ["Home numbered", "Away numbered one", "Away numbered two"] },
      },
      select: { id: true },
    }))
      await fixtures.anonymize(owner.id, id, player.id);
    const read = () => service.state(owner.id, id, id);
    let state = await read();
    assert.equal(state.privateFixtureId, id);
    assert.equal(state.tournamentMatchId, null);
    assert.equal(state.teamGameId, undefined);
    assert.equal(state.viewer.canKickoff, false);
    await assert.rejects(
      service.period(owner.id, id, id, { command: "KICKOFF", expectedRevision: state.revision }),
      { code: "OFFICIATING_NOT_READY" },
    );
    assert.equal(state.preparation?.kickoffAvailable, true);
    const save = preparationCommand(state.revision, {
      template: "SHORT",
      winner: "AWAY",
      choice: "END",
      winnerAttacks: "LEFT",
    });
    await assert.rejects(service.period(outsider.id, id, id, save), {
      code: "OFFICIATING_FIXTURE_NOT_FOUND",
    });
    state = await service.period(owner.id, id, id, save);
    assert.equal(state.viewer.canKickoff, true);
    assert.equal(state.clockSeconds, 0);
    assert.deepEqual(state.score, { home: 0, away: 0 });
    assert.equal(state.phase, "READY");
    assert.equal(state.rules, null);
    assert.deepEqual((await read()).preparation?.toss, {
      winner: "AWAY",
      choice: "END",
      winnerAttacks: "LEFT",
      firstHalf: { HOME: "RIGHT", AWAY: "LEFT" },
      secondHalf: { HOME: "LEFT", AWAY: "RIGHT" },
      firstKickoff: "HOME",
      secondKickoff: "AWAY",
    });
    assert.equal((await service.period(owner.id, id, id, save)).revision, state.revision);
    await assert.rejects(
      service.period(owner.id, id, id, preparationCommand(save.expectedRevision)),
      { code: "OFFICIATING_REVISION_CONFLICT" },
    );
    assert.equal(state.preparation?.kitColours, undefined);
    const kitColours = { HOME: "RED", AWAY: "BLUE" } as const;
    const kits = preparationCommand(state.revision, {
      ...save.preparation!,
      key: randomUUID(),
      kitColours,
    });
    state = await service.period(owner.id, id, id, kits);
    assert.deepEqual((await read()).preparation?.kitColours, kitColours);
    assert.equal((await service.period(owner.id, id, id, kits)).revision, state.revision);
    await assert.rejects(
      service.period(owner.id, id, id, {
        ...kits,
        preparation: { ...kits.preparation!, kitColours: { HOME: "WHITE", AWAY: "BLUE" } },
      }),
      { code: "OFFICIATING_REVISION_CONFLICT" },
    );
    const legacySave = preparationCommand(state.revision, {
      ...save.preparation!,
      key: randomUUID(),
    });
    state = await service.period(owner.id, id, id, legacySave);
    assert.deepEqual((await read()).preparation?.kitColours, kitColours);
    const frozenRevision = state.revision;
    await assert.rejects(service.state(outsider.id, id, id), {
      code: "OFFICIATING_FIXTURE_NOT_FOUND",
    });
    await assert.rejects(
      service.period(outsider.id, id, id, {
        command: "KICKOFF",
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_FIXTURE_NOT_FOUND" },
    );
    assert.equal((await service.myAssignments(outsider.id)).items.length, 0);
    assert.ok(
      (await service.myAssignments(owner.id)).items.some(
        (item) => item.context.type === "PRIVATE" && item.context.fixtureId === id,
      ),
    );
    const named = state.lineup.home.players.find((player) => player.name === "Player Name · #10")!;
    const assist = state.lineup.home.players.find((player) => player.name === "#1")!;
    const bench = state.lineup.home.players.find((player) => player.role === "BENCH")!;
    const away = state.lineup.away.players;
    assert.ok(named.externalPlayerId && assist.externalPlayerId && bench.externalPlayerId);
    const pair = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "der" },
      privateKeyEncoding: { type: "pkcs8", format: "der" },
    });
    const prepared = await service.prepareDeviceRecording(owner.id, id, id, {
      deviceId: randomUUID(),
      clientClockAnchor: now.toISOString(),
      recoveryPublicKey: pair.publicKey.toString("base64url"),
    });
    const token = privateDecrypt(
      {
        key: pair.privateKey,
        format: "der",
        type: "pkcs8",
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha256",
      },
      Buffer.from(prepared.credentialCiphertext, "base64url"),
    ).toString("hex");
    let sequence = 0;
    async function send(command: OfficiatingDeviceReplay["command"]) {
      const request = {
        epoch: prepared.epoch,
        token,
        sequence: ++sequence,
        idempotencyKey: randomUUID(),
        payloadDigest: devicePayloadDigest(command),
        recordedAt: now.toISOString(),
        command,
      };
      state = await service.replayDeviceCommand(owner.id, id, id, request);
      return request;
    }
    await send({
      kind: "PERIOD",
      payload: { command: "KICKOFF", expectedRevision: state.revision },
    });
    await assert.rejects(
      fixtures.addParticipant(owner.id, id, {
        side: "AWAY",
        role: "BENCH",
        consentAttested: true,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_INVALID_TRANSITION" },
    );
    assert.equal(state.phase, "FIRST_HALF");
    assert.equal(state.rules?.revision, frozenRevision);
    assert.equal(state.rules?.periodSeconds, 1500);
    assert.equal(state.rules?.regulation?.halfTimeMinutes, 5);
    assert.deepEqual((await read()).rules, state.rules);
    assert.equal(state.matchToss?.secondKickoff, "AWAY");
    assert.deepEqual((await read()).matchKitColours, kitColours);
    await assert.rejects(
      service.period(
        owner.id,
        id,
        id,
        preparationCommand(state.revision, {
          kitColours: { HOME: null, AWAY: null },
        }),
      ),
      { code: "OFFICIATING_INVALID_TRANSITION" },
    );
    advance(3);
    const goal = await send({
      kind: "EVENT",
      payload: {
        kind: "GOAL",
        side: "HOME",
        playerUserId: named.userId,
        assistUserId: assist.userId,
        commandKey: randomUUID(),
        expectedRevision: state.revision,
      },
    });
    const retry = await service.replayDeviceCommand(owner.id, id, id, goal);
    assert.equal(retry.revision, state.revision);
    assert.equal(state.timeline.filter((event) => event.kind === "GOAL").length, 1);
    assert.equal(
      state.timeline.find((event) => event.kind === "GOAL")?.externalAssistId,
      assist.userId,
    );
    assert.equal(state.fixture.completed, false);
    assert.deepEqual(state.score, { home: 1, away: 0 });
    const teamFoul = await send({
      kind: "EVENT",
      payload: {
        kind: "FOUL",
        side: "HOME",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: state.revision,
      },
    });
    const foulRetry = await service.replayDeviceCommand(owner.id, id, id, teamFoul);
    assert.equal(foulRetry.revision, state.revision);
    const teamFoulEvents = (await read()).timeline.filter(
      (event) => event.kind === "FOUL" && event.side === "HOME",
    );
    assert.equal(teamFoulEvents.length, 1);
    assert.equal(teamFoulEvents[0]?.playerUserId, null);
    for (const [index, cardKind] of (["YELLOW", "RED"] as const).entries()) {
      const player = away[index]!;
      await send({
        kind: "EVENT",
        payload: {
          kind: "FOUL",
          side: "AWAY",
          playerUserId: player.userId,
          commandKey: randomUUID(),
          expectedRevision: state.revision,
        },
      });
      const foul = state.timeline.find((event) => event.kind === "FOUL")!;
      await send({
        kind: "EVENT",
        payload: {
          kind: "CARD",
          side: "AWAY",
          playerUserId: player.userId,
          cardKind,
          foulEventId: foul.id,
          commandKey: randomUUID(),
          expectedRevision: state.revision,
        },
      });
    }
    await send({
      kind: "EVENT",
      payload: {
        kind: "SUB",
        side: "HOME",
        playerUserId: named.userId,
        incomingUserId: bench.userId,
        commandKey: randomUUID(),
        expectedRevision: state.revision,
      },
    });
    assert.equal(state.lineup.home.players.find((p) => p.userId === bench.userId)?.onField, true);
    const stop = await send({
      kind: "STOPPAGE",
      payload: {
        command: "START",
        expectedRevision: state.revision,
        commandKey: randomUUID(),
      },
    });
    const startedStoppage = state.stoppage!.id;
    advance(20);
    const duringStoppage = await read();
    assert.equal(duringStoppage.stoppage?.elapsedSeconds, 20);
    assert.equal(duringStoppage.periodElapsedSeconds, 23);
    assert.equal(duringStoppage.clockRunning, true, "stoppage is not emergency pause");
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, stop)).revision,
      state.revision,
    );
    await assert.rejects(
      send({
        kind: "STOPPAGE",
        payload: {
          command: "START",
          expectedRevision: state.revision,
          commandKey: randomUUID(),
        },
      }),
      { code: "OFFICIATING_STOPPAGE_CONFLICT" },
    );
    sequence -= 1;
    assert.equal((await read()).stoppage?.id, startedStoppage);

    const stopEnd = await send({
      kind: "STOPPAGE",
      payload: {
        command: "END",
        stoppageId: startedStoppage,
        expectedRevision: state.revision,
        commandKey: randomUUID(),
      },
    });
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, stopEnd)).revision,
      state.revision,
    );
    assert.equal(state.stoppage, null);
    assert.equal(state.stoppageTotals.firstHalfSeconds, 20);
    assert.equal(state.stoppageHistory?.length, 1);

    const pause = await send({
      kind: "PERIOD",
      payload: { command: "PAUSE", expectedRevision: state.revision },
    });
    advance(12);
    assert.equal((await read()).periodElapsedSeconds, 23);
    assert.equal((await read()).clockRunning, false);
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, pause)).revision,
      state.revision,
    );
    await send({
      kind: "PERIOD",
      payload: { command: "RESUME", expectedRevision: state.revision },
    });

    const announcement = await send({
      kind: "ADDED_TIME",
      payload: { minutes: 3, expectedRevision: state.revision },
    });
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, announcement)).revision,
      state.revision,
    );
    advance(28 * 60 + 14);
    assert.equal((await read()).phase, "FIRST_HALF", "the target is not a whistle");
    assert.equal((await read()).announcedAddedMinutes, 3);
    const firstElapsed = (await read()).periodElapsedSeconds!;
    assert.ok(firstElapsed > 25 * 60);

    const breakWhistle = await send({
      kind: "PERIOD",
      payload: {
        command: "END_FIRST_PERIOD",
        expectedRevision: state.revision,
      },
    });
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, breakWhistle)).revision,
      state.revision,
    );
    assert.equal(state.intervalRemainingSeconds, 300);
    assert.equal(state.periodElapsedSeconds, firstElapsed);
    assert.equal(state.clockRunning, false);
    advance(149);
    const reloadedBreak = await privateRefereeBoard(db, () => now).service.state(owner.id, id, id);
    assert.equal(reloadedBreak.intervalRemainingSeconds, 151);
    assert.equal(reloadedBreak.periodElapsedSeconds, firstElapsed);
    assert.deepEqual(reloadedBreak.score, { home: 1, away: 0 });
    assert.equal(reloadedBreak.announcedAddedMinutesByPeriod?.firstHalf, 3);
    await assert.rejects(
      service.period(outsider.id, id, id, {
        command: "START_SECOND_HALF",
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_FIXTURE_NOT_FOUND" },
    );
    await assert.rejects(
      send({
        kind: "PERIOD",
        payload: {
          command: "START_SECOND_HALF",
          expectedRevision: state.revision,
        },
      }),
      { code: "OFFICIATING_INVALID_TRANSITION" },
    );
    sequence -= 1;
    advance(151);
    assert.equal((await read()).intervalRemainingSeconds, 0);
    assert.equal((await read()).clockRunning, false);
    assert.equal((await read()).phase, "HALF_TIME", "interval expiry must not start play");

    const restart = await send({
      kind: "PERIOD",
      payload: {
        command: "START_SECOND_HALF",
        expectedRevision: state.revision,
      },
    });
    assert.equal(
      (await service.replayDeviceCommand(owner.id, id, id, restart)).revision,
      state.revision,
    );
    assert.equal(state.periodElapsedSeconds, 0);
    assert.equal(state.clockSeconds, firstElapsed);
    assert.equal(state.announcedAddedMinutes, 0);
    assert.equal(state.announcedAddedMinutesByPeriod?.firstHalf, 3);
    advance(27 * 60 + 14);
    const secondHalf = await read();
    assert.equal(secondHalf.periodElapsedSeconds, 27 * 60 + 14);
    assert.equal(secondHalf.phase, "SECOND_HALF");
    assert.equal(secondHalf.clockRunning, true);
    assert.equal(secondHalf.report, null);
    await send({
      kind: "PERIOD",
      payload: { command: "FULL_TIME", expectedRevision: state.revision },
    });
    assert.equal(state.report?.status, "SUBMITTED");
    assert.equal(state.fixture.completed, false, "the whistle does not confirm the result");
    await assert.rejects(
      service.period(owner.id, id, id, {
        command: "SEAL_REPORT",
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_DEVICE_CONFLICT" },
    );
    await service.acknowledgeDeviceFlush(owner.id, id, id, {
      epoch: prepared.epoch,
      token,
      acknowledgedSequence: sequence,
      outboxRemainingCount: 0,
    });
    const closed = await service.closeDeviceRecording(owner.id, id, id, {
      epoch: prepared.epoch,
      token,
      lastSequence: sequence,
    });
    assert.equal(closed.closureReceipt?.lastSequence, sequence);
    state = await read();
    const sealed = await service.period(owner.id, id, id, {
      command: "SEAL_REPORT",
      expectedRevision: state.revision,
    });
    assert.equal(sealed.report?.status, "CONFIRMED");
    assert.equal(sealed.fixture.completed, true);
    assert.equal(sealed.viewer.canControl, false);
    const board = await db.officiatingMatch.findUniqueOrThrow({
      where: { privateFixtureId: id },
    });
    const rows = await db.officiatingEvent.findMany({
      where: { officiatingMatchId: board.id },
    });
    const goalRow = rows.find((event) => event.kind === "GOAL")!;
    assert.equal(goalRow.externalPlayerId, named.userId);
    assert.equal(goalRow.externalAssistId, assist.userId);
    assert.equal(rows.find((event) => event.kind === "SUB")?.externalIncomingId, bench.userId);
    assert.ok(
      rows.every(
        (row) =>
          row.playerUserId === null && row.incomingUserId === null && row.assistUserId === null,
      ),
    );
    await assert.rejects(fixtures.anonymize(outsider.id, id, named.userId), {
      code: "OFFICIATING_FIXTURE_NOT_FOUND",
    });
    const guestBefore = await service.privateFixtureShare(null, shareToken);
    assert.deepEqual(guestBefore.score, { home: 1, away: 0 });
    assert.doesNotMatch(
      JSON.stringify(guestBefore),
      /Player Name|Registered bench|Private profile name/,
    );
    const viewerBefore = await service.privateFixtureShare(outsider.id, shareToken);
    assert.equal(viewerBefore.access, "FULL");
    if (viewerBefore.access !== "FULL") throw new Error("Expected full match projection");
    assert.ok(viewerBefore.events.some((event) => event.incomingName === "Registered bench · #21"));
    assert.doesNotMatch(
      JSON.stringify(viewerBefore),
      /Private profile name|external-|officiatingMatchId/,
    );
    assert.equal(
      (await db.officiatingPrivateParticipant.findUniqueOrThrow({ where: { id: bench.userId } }))
        .registeredUserId,
      outsider.id,
    );
    await fixtures.anonymize(owner.id, id, bench.userId);
    assert.equal(
      (await db.officiatingPrivateParticipant.findUniqueOrThrow({ where: { id: bench.userId } }))
        .registeredUserId,
      null,
    );
    await fixtures.anonymize(owner.id, id, named.userId);
    const reloaded = await privateRefereeBoard(db, () => now).service.state(owner.id, id, id);
    assert.equal(reloaded.timeline.find((event) => event.id === goalRow.id)?.playerName, "#10");
    assert.deepEqual(
      reloaded.timeline.map((event) => event.id),
      sealed.timeline.map((event) => event.id),
    );
    assert.deepEqual(reloaded.report, sealed.report);
    assert.deepEqual(reloaded.score, { home: 1, away: 0 });
    const teaser = await service.privateFixtureShare(null, shareToken);
    assert.equal(teaser.access, "TEASER");
    if (teaser.access !== "TEASER") throw new Error("Expected anonymous teaser");
    assert.deepEqual(teaser.score, { home: 1, away: 0 });
    assert.ok(teaser.redactedLabels.includes("#10"));
    assert.equal("events" in teaser, false);
    assert.equal("stats" in teaser, false);
    assert.equal("lineup" in teaser, false);
    const shared = await service.privateFixtureShare(outsider.id, shareToken);
    assert.equal(shared.access, "FULL");
    if (shared.access !== "FULL") throw new Error("Expected signed-in full projection");
    assert.equal(shared.management, null);
    assert.ok(shared.redactedLabels.includes("#10"));
    assert.deepEqual(shared.score, { home: 1, away: 0 });
    assert.deepEqual(shared.stats?.home, {
      goals: 1,
      assists: 1,
      fouls: 1,
      yellowCards: 0,
      redCards: 0,
      substitutions: 1,
    });
    assert.deepEqual(shared.stats?.away, {
      goals: 0,
      assists: 0,
      fouls: 2,
      yellowCards: 1,
      redCards: 1,
      substitutions: 0,
    });
    assert.ok(shared.events.some((event) => event.playerName === "#10"));
    assert.ok(shared.events.some((event) => event.incomingName === "#21"));
    assert.doesNotMatch(
      JSON.stringify(shared),
      /Player Name|Registered bench|Private profile name/,
    );
    assert.equal(shared.events.filter((event) => event.kind === "FOUL").length, 3);
    await assert.rejects(
      service.period(outsider.id, id, id, {
        command: "KICKOFF",
        expectedRevision: reloaded.revision,
      }),
      { code: "OFFICIATING_FIXTURE_NOT_FOUND" },
    );
    await assert.rejects(fixtures.anonymize(outsider.id, id, named.userId), {
      code: "OFFICIATING_FIXTURE_NOT_FOUND",
    });
    assert.equal(await db.user.count(), usersBefore);
    assert.equal(await db.userPresentation.count(), presentationsBefore);
    assert.equal(
      (await db.userPresentation.findUniqueOrThrow({ where: { userId: outsider.id } })).displayName,
      "Private profile name",
    );
    assert.equal(await db.teamPlayer.count(), teamPlayersBefore);
  } finally {
    // Local integration fixtures only; never delete unrelated records or hosted data.
    const board = await db.officiatingMatch.findUnique({
      where: { privateFixtureId: id },
    });
    if (board) {
      await db.officiatingEvent.deleteMany({
        where: { officiatingMatchId: board.id, kind: "CARD" },
      });
      await db.officiatingMatch.delete({ where: { id: board.id } });
    }
    await db.officiatingPrivateParticipant.deleteMany({
      where: { fixtureId: id },
    });
    await db.officiatingPrivateFixture.delete({ where: { id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, outsider.id] } },
    });
  }
});

test("a private team-only match starts with zero players and records team incidents", async () => {
  const owner = await db.user.create({ data: { identities: ["REFEREE"] } });
  await db.userPresentation.create({
    data: {
      userId: owner.id,
      username: `private-${randomUUID().slice(0, 12)}`,
      displayName: "Private QA referee",
    },
  });
  const { fixtures, service } = privateRefereeBoard(db);
  const ids: string[] = [];
  try {
    for (const teamOnly of [false, true]) {
      const { id, shareToken } = await fixtures.create(owner.id, {
        consentAttested: true,
        homeName: "Home QA",
        awayName: "Away QA",
        rosterMode: teamOnly ? "TEAM_ONLY" : "LINEUP",
        home: teamOnly ? [] : [{ nickname: "Named starter", role: "STARTER" }],
        away: teamOnly ? [] : [{ nickname: "Other starter", role: "STARTER" }],
      });
      ids.push(id);
      const read = () => service.state(owner.id, id, id);
      const initial = await read();
      if (teamOnly) {
        assert.equal(await db.officiatingPrivateParticipant.count({ where: { fixtureId: id } }), 0);
        await assert.rejects(
          fixtures.addParticipant(owner.id, id, {
            side: "HOME",
            nickname: "Cannot switch modes",
            role: "STARTER",
            consentAttested: true,
            expectedRevision: initial.revision,
          }),
          { code: "OFFICIATING_INVALID_TRANSITION" },
        );
      }
      const prepared = await service.period(owner.id, id, id, preparationCommand(initial.revision));
      const started = await service.period(owner.id, id, id, {
        command: "KICKOFF",
        expectedRevision: prepared.revision,
      });
      if (!teamOnly) {
        await fixtures.anonymize(owner.id, id, started.lineup.home.players[0]!.userId);
        assert.equal((await read()).lineup.home.players[0]?.name, "#1");
        assert.equal((await read()).lineup.away.players.length, 1);
        continue;
      }
      assert.equal(started.phase, "FIRST_HALF");
      assert.deepEqual(started.lineup.home.players, []);
      assert.deepEqual(started.lineup.away.players, []);
      const foul = await service.recordEvent(owner.id, id, id, {
        kind: "FOUL",
        side: "HOME",
        playerUserId: null,
        commandKey: randomUUID(),
        expectedRevision: started.revision,
      });
      const foulRow = foul.timeline.find((row) => row.kind === "FOUL")!;
      const card = {
        kind: "CARD",
        side: "HOME",
        playerUserId: null,
        cardKind: "RED",
        foulEventId: foulRow.id,
        commandKey: randomUUID(),
        expectedRevision: foul.revision,
      } as const;
      const result = await service.recordEvent(owner.id, id, id, card);
      assert.equal((await service.recordEvent(owner.id, id, id, card)).revision, result.revision);
      const saved = await read();
      assert.equal(saved.timeline.filter((row) => row.kind === "CARD").length, 1);
      assert.equal(saved.timeline.find((row) => row.kind === "CARD")?.playerUserId, null);
      const share = await service.privateFixtureShare(owner.id, shareToken);
      assert.equal(share.access, "FULL");
      if (share.access !== "FULL") throw new Error("Expected full team statistics");
      assert.equal(share.stats?.home.fouls, 1);
      assert.equal(share.stats?.home.redCards, 1);
      assert.ok(share.events.every((event) => event.playerName === null));
      assert.deepEqual((await service.privateFixtureShare(null, shareToken)).redactedLabels, []);
      assert.deepEqual(saved.lineup.home.players, []);
      assert.deepEqual(saved.lineup.away.players, []);
      assert.equal(await db.officiatingPrivateParticipant.count({ where: { fixtureId: id } }), 0);
    }
  } finally {
    for (const id of ids) {
      const board = await db.officiatingMatch.findUnique({ where: { privateFixtureId: id } });
      if (board) {
        await db.officiatingEvent.deleteMany({
          where: { officiatingMatchId: board.id, kind: "CARD" },
        });
        await db.officiatingMatch.delete({ where: { id: board.id } });
      }
      await db.officiatingPrivateParticipant.deleteMany({ where: { fixtureId: id } });
      await db.officiatingPrivateFixture.delete({ where: { id } });
    }
    await db.user.delete({ where: { id: owner.id } });
  }
});

test("private fixture HTTP endpoints enforce authenticated owner and consent", async () => {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL!,
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("HTTP test server did not bind");
  const origin = `http://127.0.0.1:${address.port}`;
  const registered: string[] = [];
  let fixtureId: string | undefined;
  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    fetch(`${origin}${path}`, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        ...(cookie && { cookie }),
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  async function register() {
    const username = `prv_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const result = await call("POST", "/api/public/v1/auth/register", undefined, {
      loginUsername: username,
      displayUsername: username,
      displayName: "Private match test",
      password: randomUUID(),
    });
    assert.equal(result.status, 201);
    const cookie = result.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const credential = await db.webCredential.findFirstOrThrow({
      where: { loginUsername: username },
      select: { userId: true },
    });
    registered.push(credential.userId);
    return { id: credential.userId, cookie, username };
  }
  try {
    const owner = await register();
    const outsider = await register();
    await db.user.update({ where: { id: owner.id }, data: { identities: ["REFEREE"] } });
    const input = {
      homeName: "External home",
      awayName: "External away",
      home: [{ role: "STARTER", nickname: "Guest striker", number: 1 }],
      away: [{ role: "STARTER", nickname: "Guest defender" }],
      consentAttested: true,
    };
    const endpoint = "/api/v1/officiating/private";
    const withoutConsent = await call("POST", endpoint, owner.cookie, {
      ...input,
      consentAttested: false,
    });
    assert.equal(withoutConsent.status, 400);
    assert.equal(
      (await call("POST", endpoint, owner.cookie, { ...input, away: [{ role: "STARTER" }] }))
        .status,
      400,
      "an incomplete lineup must not create placeholder players",
    );
    assert.equal(
      (await call("POST", endpoint, owner.cookie, { ...input, rosterMode: "TEAM_ONLY", away: [] }))
        .status,
      400,
      "team-only mode cannot mix team-only and a real lineup",
    );
    const notReferee = await call("POST", endpoint, outsider.cookie, input);
    assert.equal(notReferee.status, 403);
    const created = await call("POST", endpoint, owner.cookie, input);
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { id: string; shareToken: string };
    fixtureId = createdBody.id;
    assert.ok(fixtureId);
    const { shareToken } = createdBody;
    assert.match(shareToken, /^[a-f0-9-]{36}$/);
    assert.notEqual(shareToken, fixtureId);
    const base = `${endpoint}/${fixtureId}/referee`;
    const visible = await call("GET", base, owner.cookie);
    assert.equal(visible.status, 200);
    assert.equal(visible.headers.get("cache-control"), "private, no-store");
    const state = (await visible.json()) as {
      revision: number;
      lineup: { home: { players: { externalPlayerId: string }[] } };
    };
    const roster = `${endpoint}/${fixtureId}/participants`;
    const bench = {
      side: "HOME",
      role: "BENCH",
      nickname: "Guest winger",
      number: 18,
      consentAttested: true,
      expectedRevision: state.revision,
    };
    assert.equal((await call("POST", roster, outsider.cookie, bench)).status, 404);
    assert.equal(
      (await call("POST", roster, owner.cookie, { ...bench, consentAttested: false })).status,
      400,
    );
    assert.equal((await call("POST", roster, owner.cookie, bench)).status, 201);
    assert.equal((await call("POST", roster, owner.cookie, bench)).status, 409);
    const linked = {
      ...bench,
      expectedRevision: state.revision + 1,
      number: 20,
      nickname: "Registered winger",
      registeredUsername: outsider.username,
    };
    assert.equal((await call("POST", roster, owner.cookie, linked)).status, 201);
    assert.equal(
      (
        await call("POST", roster, owner.cookie, {
          ...linked,
          expectedRevision: state.revision + 2,
          number: 21,
        })
      ).status,
      409,
    );
    const participants = await db.officiatingPrivateParticipant.findMany({ where: { fixtureId } });
    assert.equal(participants.find((row) => row.number === 18)?.nickname, "Guest winger");
    assert.equal(participants.find((row) => row.number === 20)?.registeredUserId, outsider.id);
    const ownerProjection = await call("GET", `${base}/share`, owner.cookie);
    assert.deepEqual(((await ownerProjection.json()) as { management: unknown }).management, {
      fixtureId,
      shareToken,
    });
    assert.equal(
      (await call("GET", `/api/public/v1/officiating/private/${fixtureId}/share`)).status,
      404,
    );
    assert.equal((await call("GET", `${base}/share`, outsider.cookie)).status, 404);
    const outsiderRedact = await call(
      "PATCH",
      `${endpoint}/${fixtureId}/participants/${state.lineup.home.players[0]!.externalPlayerId}/anonymize`,
      outsider.cookie,
    );
    assert.equal(outsiderRedact.status, 404);
    const ownerRedact = await call(
      "PATCH",
      `${endpoint}/${fixtureId}/participants/${state.lineup.home.players[0]!.externalPlayerId}/anonymize`,
      owner.cookie,
    );
    assert.equal(ownerRedact.status, 200);
    const publicShare = await call("GET", `/api/public/v1/officiating/private/${shareToken}/share`);
    assert.equal(publicShare.status, 200);
    const teaser = (await publicShare.json()) as Record<string, unknown>;
    assert.equal(teaser.access, "TEASER");
    assert.deepEqual(teaser.redactedLabels, ["#1"]);
    assert.equal(JSON.stringify(teaser).includes("Guest winger"), false);
    assert.equal(JSON.stringify(teaser).includes("Registered winger"), false);
    assert.deepEqual(
      Object.keys(teaser).sort(),
      [
        "access",
        "homeName",
        "awayName",
        "scheduledAt",
        "completed",
        "score",
        "redactedLabels",
      ].sort(),
    );
    assert.equal("events" in teaser, false);
    assert.equal("stats" in teaser, false);
    assert.equal("lineup" in teaser, false);
    const signedShare = await call(
      "GET",
      `${endpoint}/${shareToken}/referee/share`,
      outsider.cookie,
    );
    assert.equal(signedShare.status, 200);
    const full = (await signedShare.json()) as Record<string, unknown>;
    assert.equal(full.access, "FULL");
    assert.equal(full.management, null);
    assert.equal(JSON.stringify(full).includes(outsider.username), false);
    assert.deepEqual(full.redactedLabels, ["#1"]);
    assert.equal(full.stats, null);
    assert.deepEqual(full.events, []);
    assert.equal("events" in full, true);
    assert.equal("stats" in full, true);
    const forbiddenOfficiating = await call("POST", `${base}/events`, outsider.cookie, {
      kind: "GOAL",
      side: "HOME",
      playerUserId: null,
      commandKey: randomUUID(),
      expectedRevision: state.revision,
    });
    assert.equal(forbiddenOfficiating.status, 404);
    assert.ok(state.lineup.home.players[0]?.externalPlayerId);
    const refused = await call("GET", base, outsider.cookie);
    assert.equal(refused.status, 404);
    const refusedKickoff = await call("POST", `${base}/period`, outsider.cookie, {
      command: "KICKOFF",
      expectedRevision: state.revision,
    });
    assert.equal(refusedKickoff.status, 404);
    const redact = await call(
      "PATCH",
      `${endpoint}/${fixtureId}/participants/${state.lineup.home.players[0]!.externalPlayerId}/anonymize`,
      outsider.cookie,
    );
    assert.equal(redact.status, 404);
    const anonymous = await call("GET", base);
    assert.equal(anonymous.status, 401);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fixtureId) {
      await db.officiatingMatch.deleteMany({ where: { privateFixtureId: fixtureId } });
      await db.officiatingPrivateParticipant.deleteMany({ where: { fixtureId } });
      await db.officiatingPrivateFixture.delete({ where: { id: fixtureId } });
    }
    await db.user.deleteMany({ where: { id: { in: registered } } });
  }
});
