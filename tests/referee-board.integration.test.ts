import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import { constants, generateKeyPairSync, privateDecrypt } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import {
  officiatingPeriodSchema,
  officiatingStoppageSchema,
  type OfficiatingStoppage,
} from "@hooma/contracts/officiating";
import { devicePayloadDigest } from "../apps/api/src/modules/officiating/domain/device-sync.js";
import { createFixtureSportingRecords } from "../apps/api/src/bootstrap/fixture-sporting-records.js";
import { createTournamentBoardStore } from "../apps/api/src/bootstrap/tournament-board-store.js";
import { expireRefereeBoards } from "../apps/api/src/bootstrap/referee-expiration.js";
import { RefereeBoardService } from "../apps/api/src/modules/officiating/application/referee-board.service.js";
import { PrismaRefereeBoardStore } from "../apps/api/src/modules/officiating/infrastructure/prisma-referee-board.store.js";
import {
  tournamentOfficialResultWriter,
  tournamentRefereeFixturePort,
} from "../apps/api/src/bootstrap/referee-board-ports.js";
import { tournamentTeamsPort } from "../apps/api/src/bootstrap/tournament-teams.js";
import { TournamentService } from "../apps/api/src/modules/tournaments/application/tournament.service.js";
import { PrismaFixtureOfficiationGuard } from "../apps/api/src/modules/officiating/infrastructure/prisma-fixture-officiation-guard.js";
import { PrismaTournamentRepository } from "../apps/api/src/modules/tournaments/infrastructure/prisma-tournament.repository.js";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for Referee Board tests");

const db = getDatabaseClient();

function deviceRecoveryIdentity() {
  const pair = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "der" },
  });
  return {
    recoveryPublicKey: pair.publicKey.toString("base64url"),
    recover(credentialCiphertext: string) {
      return privateDecrypt(
        {
          key: pair.privateKey,
          format: "der",
          type: "pkcs8",
          padding: constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: "sha256",
        },
        Buffer.from(credentialCiphertext, "base64url"),
      ).toString("hex");
    },
  };
}

async function prepareTestDeviceRecording(
  service: RefereeBoardService,
  actorUserId: string,
  tournamentId: string,
  matchId: string,
  deviceId: string,
  clientClockAnchor: string,
) {
  const identity = deviceRecoveryIdentity();
  const prepared = await service.prepareDeviceRecording(actorUserId, tournamentId, matchId, {
    deviceId,
    clientClockAnchor,
    recoveryPublicKey: identity.recoveryPublicKey,
  });
  return { ...prepared, token: identity.recover(prepared.credentialCiphertext) };
}

/** A test clock the service reads, so elapsed match time is exact and reproducible. */
function clockAt(start: Date) {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance: (seconds: number) => {
      current += seconds * 1000;
    },
  };
}

async function setup(
  competition: "KNOCKOUT" | "LEAGUE" = "KNOCKOUT",
  extraTime?: {
    halfDurationMinutes?: number;
    mode?: "STANDARD" | "GOLDEN_GOAL";
    shootoutInitialKicks?: 3 | 5;
    substitutionLimit?: number;
  },
) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const organizer = await db.user.create({ data: {} });
  const official = await db.user.create({ data: {} });
  const replacementOfficial = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  await db.userPresentation.createMany({
    data: [
      { userId: official.id, username: `ref-${suffix}`, displayName: "Amine B." },
      {
        userId: replacementOfficial.id,
        username: `candidate-${suffix}`,
        displayName: "Sara K.",
      },
    ],
  });
  const homeManager = await db.user.create({ data: {} });
  const awayManager = await db.user.create({ data: {} });
  const [home, away] = await Promise.all(
    [homeManager, awayManager].map((manager, index) =>
      db.team.create({
        data: {
          slug: `ref-${suffix}-${index}`,
          name: index === 0 ? "Carthage FC" : "Sfax United",
          createdByUserId: manager.id,
        },
      }),
    ),
  );
  const players = {
    home1: await db.user.create({ data: {} }),
    home2: await db.user.create({ data: {} }),
    away1: await db.user.create({ data: {} }),
    benchOutsider: await db.user.create({ data: {} }),
  };
  await db.teamPlayer.createMany({
    data: [
      { teamId: home!.id, userId: players.home1.id, positions: [] },
      { teamId: home!.id, userId: players.home2.id, positions: [] },
      { teamId: away!.id, userId: players.away1.id, positions: [] },
    ],
  });
  const teams = { home: home!, away: away! };
  const managerOf = new Map([
    [home!.id, homeManager.id],
    [away!.id, awayManager.id],
  ]);
  const tournaments = new TournamentService(
    new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
    tournamentTeamsPort(
      {
        canManageTeamEvents: async (teamId, userId) => managerOf.get(teamId) === userId,
        publicIdentities: async (teamIds) =>
          [teams.home, teams.away]
            .filter((team) => teamIds.includes(team.id))
            .map((team) => ({ id: team.id, name: team.name, badgeUrl: null })),
      },
      db,
    ),
  );
  const tournament = await tournaments.create(organizer.id, {
    name: `Referee cup ${suffix}`,
    competition,
    extraTime,
    format: "FIVE_V_FIVE",
    maxTeams: 2,
    timezone: "Africa/Tunis",
  });
  await tournaments.register(homeManager.id, tournament.id, teams.home.id);
  await tournaments.register(awayManager.id, tournament.id, teams.away.id);
  const detail = await tournaments.detail(organizer.id, tournament.id);
  for (const entry of detail.entries) {
    await tournaments.decide(organizer.id, tournament.id, entry.id, "ACCEPTED");
  }
  await tournaments.start(organizer.id, tournament.id, {});
  const started = await tournaments.detail(organizer.id, tournament.id);
  const match = started.matches[0]!;

  const clock = clockAt(new Date("2026-12-13T18:00:00Z"));
  const board = (now = clock.now) =>
    new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(tournaments),
      now,
      { enabled: true, results: tournamentOfficialResultWriter(tournaments) },
    );
  return {
    tournaments,
    tournament,
    match,
    organizer,
    official,
    officialUsername: `ref-${suffix}`,
    replacementOfficial,
    replacementUsername: `candidate-${suffix}`,
    outsider,
    homeManager,
    awayManager,
    players,
    teams,
    clock,
    board,
    async cleanup() {
      // Lineup rows reference entries with RESTRICT, so they are removed before the tournament.
      await db.tournamentMatchLineup.deleteMany({ where: { matchId: match.id } });
      await db.tournament.delete({ where: { id: tournament.id } }).catch(() => undefined);
      await db.teamPlayer.deleteMany({ where: { teamId: { in: [teams.home.id, teams.away.id] } } });
      await db.team.deleteMany({ where: { id: { in: [teams.home.id, teams.away.id] } } });
      await db.user.deleteMany({
        where: {
          id: {
            in: [
              organizer.id,
              official.id,
              replacementOfficial.id,
              outsider.id,
              homeManager.id,
              awayManager.id,
              ...Object.values(players).map((player) => player.id),
            ],
          },
        },
      });
    },
  };
}

test("Tournament organizer can resolve and replace a referee by username before kickoff", async () => {
  const f = await setup();
  try {
    const service = f.board();
    await db.teamResponsibilityAssignment.createMany({
      data: [
        { teamId: f.teams.home.id, userId: f.homeManager.id, role: "COACH" },
        { teamId: f.teams.away.id, userId: f.awayManager.id, role: "ASSISTANT" },
      ],
    });
    await db.userPresentation.createMany({
      data: [
        { userId: f.homeManager.id, username: `coach-${f.match.id}`, displayName: "Coach" },
        { userId: f.awayManager.id, username: `manager-${f.match.id}`, displayName: "Manager" },
        { userId: f.players.home1.id, username: `player-${f.match.id}`, displayName: "Player" },
      ],
    });
    let state = await service.setActivation(f.organizer.id, f.tournament.id, f.match.id, {
      enabled: true,
      expectedRevision: 0,
    });
    assert.deepEqual(
      state.appointmentCandidates?.map(({ displayName, roles }) => [displayName, roles]),
      [
        ["Coach", ["COACH"]],
        ["Manager", ["MANAGER"]],
        ["Player", ["PLAYER"]],
      ],
    );
    assert.equal(
      (await service.state(f.outsider.id, f.tournament.id, f.match.id)).appointmentCandidates,
      undefined,
    );
    for (const candidate of state.appointmentCandidates ?? []) {
      state = await service.appoint(f.organizer.id, f.tournament.id, f.match.id, {
        mode: "USERNAME",
        username: candidate.username,
        expectedRevision: state.revision,
      });
      assert.equal(state.assignment?.officialName, candidate.displayName);
    }
    state = await service.appoint(f.organizer.id, f.tournament.id, f.match.id, {
      mode: "USERNAME",
      username: f.officialUsername,
      expectedRevision: state.revision,
    });
    assert.equal(state.assignment?.officialName, "Amine B.");
    state = await service.appoint(f.organizer.id, f.tournament.id, f.match.id, {
      mode: "USERNAME",
      username: f.replacementUsername,
      expectedRevision: state.revision,
    });
    assert.equal(state.assignment?.status, "PENDING");
    assert.equal(state.assignment?.officialName, "Sara K.");
    const reloaded = await f.board().state(f.organizer.id, f.tournament.id, f.match.id);
    assert.equal(reloaded.assignment?.id, state.assignment?.id);
    assert.equal(reloaded.assignment?.officialName, "Sara K.");
    await assert.rejects(
      service.appoint(f.outsider.id, f.tournament.id, f.match.id, {
        mode: "USERNAME",
        username: f.replacementUsername,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    await assert.rejects(
      service.appoint(f.organizer.id, f.tournament.id, f.match.id, {
        mode: "USERNAME",
        username: `missing-${f.match.id}`,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_OFFICIAL_NOT_ELIGIBLE" },
    );
    const disabled = await db.userSanction.create({
      data: {
        targetUserId: f.official.id,
        actorUserId: f.organizer.id,
        actionType: "ACCOUNT_DISABLED",
        reason: "Integration fixture",
      },
    });
    try {
      await assert.rejects(
        service.appoint(f.organizer.id, f.tournament.id, f.match.id, {
          mode: "USERNAME",
          username: f.officialUsername,
          expectedRevision: state.revision,
        }),
        { code: "OFFICIATING_OFFICIAL_NOT_ELIGIBLE" },
      );
    } finally {
      await db.userSanction.delete({ where: { id: disabled.id } });
    }
    const unchanged = await service.state(f.organizer.id, f.tournament.id, f.match.id);
    assert.equal(unchanged.assignment?.id, state.assignment?.id);
    assert.equal(unchanged.revision, state.revision);
    const t = f.tournament.id;
    const m = f.match.id;
    await f.tournaments.freezeLineup(f.homeManager.id, t, m, f.match.homeEntryId!, {
      starterUserIds: [f.players.home1.id],
      benchUserIds: [],
    });
    await f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, {
      starterUserIds: [f.players.away1.id],
      benchUserIds: [],
    });
    state = await service.respond(f.replacementOfficial.id, t, m, {
      decision: "ACCEPT",
      expectedRevision: state.revision,
    });
    await assert.rejects(
      service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: state.revision }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    state = await service.period(
      f.replacementOfficial.id,
      t,
      m,
      preparationCommand(state.revision),
    );
    const [kickoff, replacement] = await Promise.allSettled([
      service.period(f.replacementOfficial.id, t, m, {
        command: "KICKOFF",
        expectedRevision: state.revision,
      }),
      service.appoint(f.organizer.id, t, m, {
        mode: "USERNAME",
        username: f.officialUsername,
        expectedRevision: state.revision,
      }),
    ]);
    assert.equal(
      [kickoff, replacement].filter((result) => result.status === "fulfilled").length,
      1,
    );
    let final = await service.state(f.organizer.id, t, m);
    if (replacement.status === "fulfilled") {
      final = await service.respond(f.official.id, t, m, {
        decision: "ACCEPT",
        expectedRevision: final.revision,
      });
      final = await service.period(f.official.id, t, m, {
        command: "KICKOFF",
        expectedRevision: final.revision,
      });
    }
    assert.notEqual(final.phase, "READY");
    await assert.rejects(
      service.appoint(f.organizer.id, t, m, {
        mode: "USERNAME",
        username: f.replacementUsername,
        expectedRevision: final.revision,
      }),
      { code: "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE" },
    );
    assert.equal((await service.state(f.organizer.id, t, m)).revision, final.revision);
  } finally {
    await f.cleanup();
  }
});

for (const sheets of [0, 1, 2]) {
  test(`Tournament kickoff accepts ${sheets} team sheets and preserves attribution`, async () => {
    const f = await setup();
    try {
      const t = f.tournament.id;
      const m = f.match.id;
      const actor = f.official.id;
      const service = f.board();
      const scheduledAt = "2030-12-13T18:00:00.000Z";
      await f.tournaments.schedule(f.organizer.id, t, m, { scheduledAt });
      const home = { starterUserIds: [f.players.home1.id], benchUserIds: [] };
      const away = { starterUserIds: [f.players.away1.id], benchUserIds: [] };
      if (sheets > 0)
        await f.tournaments.freezeLineup(f.homeManager.id, t, m, f.match.homeEntryId!, home);
      if (sheets > 1)
        await f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, away);
      let state = await service.setActivation(f.organizer.id, t, m, {
        enabled: true,
        expectedRevision: 0,
      });
      state = await service.appoint(f.organizer.id, t, m, {
        mode: "USERNAME",
        username: f.officialUsername,
        expectedRevision: state.revision,
      });
      state = await service.respond(actor, t, m, {
        decision: "ACCEPT",
        expectedRevision: state.revision,
      });
      state = await service.period(actor, t, m, preparationCommand(state.revision));
      assert.equal(state.preparation?.rosterReady, sheets === 2);
      assert.equal(state.viewer.canKickoff, true);
      state = await service.period(actor, t, m, {
        command: "KICKOFF",
        expectedRevision: state.revision,
      });
      assert.equal(state.phase, "FIRST_HALF");
      assert.equal(state.fixture.scheduledAt, scheduledAt);
      assert.equal(state.lineup.home.players.length, sheets > 0 ? 1 : 0);
      assert.equal(state.lineup.away.players.length, sheets > 1 ? 1 : 0);
      state = await service.recordEvent(actor, t, m, {
        kind: "GOAL",
        side: "HOME",
        commandKey: "optional-sheets-goal-01",
        expectedRevision: state.revision,
        playerUserId: sheets > 0 ? f.players.home1.id : null,
      });
      assert.equal(state.score.home, 1);
      if (sheets < 2) {
        await assert.rejects(
          f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, away),
          { code: "TOURNAMENT_LINEUP_LOCKED" },
        );
        await assert.rejects(
          service.recordEvent(actor, t, m, {
            kind: "GOAL",
            side: "AWAY",
            playerUserId: f.players.away1.id,
            commandKey: "optional-sheets-goal-02",
            expectedRevision: state.revision,
          }),
          { code: "OFFICIATING_PARTICIPANT_INVALID" },
        );
      }
    } finally {
      await f.cleanup();
    }
  });
}

test("Referee Board journey: lineup, appointment, kickoff, clock, stoppage, events, periods, no Tournament write", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const homeEntry = f.match.homeEntryId!;
    const awayEntry = f.match.awayEntryId!;
    const service = f.board();

    // Optional referee mode is off until the organizer turns it on; appointments are refused while off.
    let state = await service.state(f.organizer.id, t, m);
    assert.equal(state.enabled, false);
    await assert.rejects(
      service.appoint(f.organizer.id, t, m, {
        mode: "APPOINT",
        officialUserId: f.official.id,
        expectedRevision: 0,
      }),
      { code: "OFFICIATING_NOT_ENABLED" },
    );

    // Only the organizer may switch it on.
    await assert.rejects(
      service.setActivation(f.outsider.id, t, m, { enabled: true, expectedRevision: 0 }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    state = await service.setActivation(f.organizer.id, t, m, {
      enabled: true,
      expectedRevision: 0,
    });
    assert.equal(state.enabled, true);
    assert.equal(state.revision, 1);

    // Once officiated, the manual result and cancellation paths refuse the fixture (one authority at a time).
    await assert.rejects(
      f.tournaments.recordResult(f.organizer.id, t, m, { homeScore: 3, awayScore: 0 }),
      { code: "TOURNAMENT_FIXTURE_OFFICIATED" },
    );
    await assert.rejects(f.tournaments.cancel(f.organizer.id, t), {
      code: "TOURNAMENT_FIXTURE_OFFICIATED",
    });
    await assert.rejects(
      f.tournaments.correctResult(f.organizer.id, t, m, {
        homeScore: 3,
        awayScore: 0,
        reason: "manual correction attempt",
      }),
      { code: "TOURNAMENT_FIXTURE_OFFICIATED" },
    );
    assert.equal((await db.tournament.findUnique({ where: { id: t } }))?.status, "IN_PROGRESS");

    // A stale expected revision is refused, not silently applied.
    await assert.rejects(
      service.appoint(f.organizer.id, t, m, {
        mode: "APPOINT",
        officialUserId: f.official.id,
        expectedRevision: 0,
      }),
      { code: "OFFICIATING_REVISION_CONFLICT" },
    );

    // An external appointee is PENDING: they see it, but cannot control the fixture yet.
    state = await service.appoint(f.organizer.id, t, m, {
      mode: "APPOINT",
      officialUserId: f.official.id,
      expectedRevision: 1,
    });
    assert.equal(state.assignment?.status, "PENDING");
    assert.equal(state.assignment?.officialName, "Amine B.", "the canonical presentation name");
    const pendingView = await service.state(f.official.id, t, m);
    assert.equal(pendingView.viewer.role, "PENDING_OFFICIAL");
    assert.equal(pendingView.viewer.canControl, false);
    await assert.rejects(
      service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: 2 }),
      { code: "OFFICIATING_FORBIDDEN" },
      "a pending appointment never grants control",
    );

    // Another user cannot accept on the official's behalf.
    await assert.rejects(
      service.respond(f.outsider.id, t, m, { decision: "ACCEPT", expectedRevision: 2 }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    state = await service.respond(f.official.id, t, m, { decision: "ACCEPT", expectedRevision: 2 });
    assert.equal(state.assignment?.status, "ACTIVE");
    assert.equal(state.viewer.role, "OFFICIAL");
    assert.equal(state.viewer.canControl, true);

    // Replacement behavior is covered with two distinct officials in the focused reassignment journey.

    state = await service.period(f.official.id, t, m, preparationCommand(state.revision));
    assert.equal(state.preparation?.rosterReady, false);
    assert.equal(state.viewer.canKickoff, true);
    assert.equal((await service.state(f.official.id, t, m)).phase, "READY");
    assert.equal(
      (await service.state(f.official.id, t, m)).rules,
      null,
      "no rule snapshot before kickoff",
    );

    // Lineups are frozen by Tournament, per side, by that Team's manager, from active members only.
    await assert.rejects(
      f.tournaments.freezeLineup(f.outsider.id, t, m, homeEntry, {
        starterUserIds: [f.players.home1.id],
        benchUserIds: [],
      }),
      { code: "TOURNAMENT_TEAM_MANAGER_REQUIRED" },
    );
    await assert.rejects(
      f.tournaments.freezeLineup(f.homeManager.id, t, m, homeEntry, {
        starterUserIds: [f.players.home1.id],
        benchUserIds: [f.players.benchOutsider.id],
      }),
      { code: "TOURNAMENT_LINEUP_INVALID" },
      "a player outside the Team cannot be frozen into its lineup",
    );
    await f.tournaments.freezeLineup(f.homeManager.id, t, m, homeEntry, {
      starterUserIds: [f.players.home1.id],
      benchUserIds: [f.players.home2.id],
    });
    await f.tournaments.freezeLineup(f.awayManager.id, t, m, awayEntry, {
      starterUserIds: [f.players.away1.id],
      benchUserIds: [],
    });
    await assert.rejects(
      f.tournaments.freezeLineup(f.homeManager.id, t, m, homeEntry, {
        starterUserIds: [f.players.home1.id],
        benchUserIds: [],
      }),
      { code: "TOURNAMENT_LINEUP_FROZEN" },
      "a frozen lineup is never rewritten",
    );

    // Kickoff is an explicit command. Nothing starts on its own.
    state = await service.state(f.official.id, t, m);
    assert.equal(state.phase, "READY");
    assert.equal(state.clockSeconds, 0);
    assert.equal(state.lineup.home.frozen, true);
    assert.equal(
      state.lineup.home.players.find((p) => p.userId === f.players.home1.id)?.onField,
      true,
    );
    f.clock.advance(3600);
    assert.equal(
      (await service.state(f.official.id, t, m)).phase,
      "READY",
      "time passing does not kick off",
    );

    const preparedRevision = state.revision;
    state = await service.period(f.official.id, t, m, {
      command: "KICKOFF",
      expectedRevision: preparedRevision,
    });
    await assert.rejects(
      service.appoint(f.organizer.id, t, m, {
        mode: "USERNAME",
        username: f.replacementUsername,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE" },
    );
    const afterRejectedReplacement = await service.state(f.organizer.id, t, m);
    assert.equal(afterRejectedReplacement.assignment?.officialUserId, f.official.id);
    assert.equal(afterRejectedReplacement.revision, state.revision);
    assert.equal(state.phase, "FIRST_HALF");
    assert.equal(state.clockRunning, true);
    // The rule set is frozen with the kickoff anchor, in the same transaction and under the same lock.
    assert.deepEqual(state.rules, {
      revision: preparedRevision,
      periodSeconds: 2700,
      regulation: {
        template: "STANDARD",
        clockMode: "CONTINUOUS",
        resolution: "KNOCKOUT",
        halfTimeMinutes: 0,
      },
    });
    assert.deepEqual(
      (await db.officiatingMatch.findUniqueOrThrow({ where: { tournamentMatchId: m } }))
        .rulesRevision,
      preparedRevision,
    );
    await assert.rejects(
      service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: state.revision }),
      { code: "OFFICIATING_INVALID_TRANSITION" },
    );

    // The authoritative anchor: 90 seconds later the clock reads 90, and a fresh service (a reload) agrees.
    f.clock.advance(90);
    assert.equal((await service.state(f.official.id, t, m)).clockSeconds, 90);
    assert.equal(
      (await f.board().state(f.official.id, t, m)).clockSeconds,
      90,
      "reload recovers the same clock",
    );

    // Stoppage stopwatch: the match clock keeps running; the closed stoppage is booked to the first half.
    state = await service.stoppage(f.official.id, t, m, {
      command: "START",
      expectedRevision: state.revision,
    });
    assert.ok(state.stoppage, "a stoppage is running");
    f.clock.advance(40);
    state = await service.state(f.official.id, t, m);
    assert.equal(state.clockSeconds, 130, "the running clock is not paused by the stoppage");
    assert.equal(state.stoppage?.elapsedSeconds, 40);
    await assert.rejects(
      service.stoppage(f.official.id, t, m, { command: "START", expectedRevision: state.revision }),
      { code: "OFFICIATING_STOPPAGE_CONFLICT" },
    );
    state = await service.stoppage(f.official.id, t, m, {
      command: "END",
      expectedRevision: state.revision,
    });
    assert.equal(state.stoppage, null);
    assert.deepEqual(state.stoppageTotals, { firstHalfSeconds: 40, secondHalfSeconds: 0 });

    // Goal: recorded once. A retry of the same command returns the stored event, not a duplicate.
    const goal = {
      kind: "GOAL" as const,
      commandKey: "goal-home-000001",
      side: "HOME" as const,
      playerUserId: f.players.home1.id,
      expectedRevision: state.revision,
    };
    state = await service.recordEvent(f.official.id, t, m, goal);
    assert.equal(state.score.home, 1);
    const retried = await service.recordEvent(f.official.id, t, m, {
      ...goal,
      expectedRevision: 0,
    });
    assert.equal(retried.score.home, 1, "the retried goal is not counted twice");
    assert.equal(retried.timeline.length, 1);
    assert.equal(
      retried.timeline[0]!.playerName,
      null,
      "no player name without a presentation row",
    );

    // Command identity: a reused key with different content is a conflict; a retry from anyone else is refused.
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        ...goal,
        side: "AWAY",
        playerUserId: f.players.away1.id,
      }),
      { code: "OFFICIATING_COMMAND_CONFLICT" },
    );
    await assert.rejects(
      service.recordEvent(f.outsider.id, t, m, { ...goal, expectedRevision: 0 }),
      { code: "OFFICIATING_FORBIDDEN" },
    );

    // Eligibility is the frozen lineup: a player not frozen for that side is refused.
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "FOUL",
        commandKey: "foul-bad-000001",
        side: "AWAY",
        playerUserId: f.players.home1.id,
        expectedRevision: retried.revision,
      }),
      { code: "OFFICIATING_PARTICIPANT_INVALID" },
    );

    // A foul, then one card linked to it: the card must name the same side and player as the foul.
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "FOUL",
      commandKey: "foul-away-000001",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: retried.revision,
    });
    const foul = state.timeline.find((event) => event.kind === "FOUL")!;
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "CARD",
        commandKey: "card-away-000009",
        side: "AWAY",
        cardKind: "YELLOW",
        playerUserId: null,
        foulEventId: foul.id,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_CARD_LINK_INVALID" },
      "a card cannot link to a foul against a different player",
    );
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "CARD",
      commandKey: "card-away-000001",
      side: "AWAY",
      cardKind: "YELLOW",
      playerUserId: f.players.away1.id,
      foulEventId: foul.id,
      expectedRevision: state.revision,
    });
    assert.equal(state.timeline.find((event) => event.kind === "CARD")?.foulEventId, foul.id);
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "CARD",
        commandKey: "card-away-000002",
        side: "AWAY",
        cardKind: "RED",
        playerUserId: f.players.away1.id,
        foulEventId: foul.id,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_EVENT_NOT_ALLOWED" },
      "one foul carries one card",
    );

    // Substitution: the player coming off must be on the pitch and the one coming on a frozen substitute.
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "SUB",
      commandKey: "sub-home-000001",
      side: "HOME",
      playerUserId: f.players.home1.id,
      incomingUserId: f.players.home2.id,
      expectedRevision: state.revision,
    });
    const homePlayers = state.lineup.home.players;
    assert.equal(homePlayers.find((p) => p.userId === f.players.home1.id)?.onField, false);
    assert.equal(homePlayers.find((p) => p.userId === f.players.home2.id)?.onField, true);
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "SUB",
        commandKey: "sub-home-000002",
        side: "HOME",
        playerUserId: f.players.home1.id,
        incomingUserId: f.players.home2.id,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_SUBSTITUTION_INVALID" },
      "the player already substituted off is not on the pitch",
    );
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "SUB",
        commandKey: "sub-home-000003",
        side: "HOME",
        playerUserId: f.players.home2.id,
        incomingUserId: f.players.benchOutsider.id,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_PARTICIPANT_INVALID" },
    );

    // Read-back by role: a plain viewer sees the score, goals and substitutions, never the assignment or
    // disciplinary facts (fouls and cards).
    const viewer = await service.state(f.outsider.id, t, m);
    assert.equal(viewer.viewer.role, "VIEWER");
    assert.deepEqual(viewer.lineup.home.players, []);
    assert.deepEqual(viewer.lineup.away.players, []);
    assert.ok(
      viewer.timeline.every(
        (event) =>
          event.playerName === null && event.incomingName === null && event.assistName === null,
      ),
    );
    assert.equal(viewer.assignment, null, "no assignment identity for a viewer");
    assert.deepEqual(viewer.score, { home: 1, away: 0 });
    assert.ok(viewer.timeline.every((event) => event.kind === "GOAL" || event.kind === "SUB"));
    assert.ok(viewer.timeline.every((event) => event.foulEventId === null));
    assert.ok(
      viewer.timeline.every((event) => event.playerUserId === null && event.commandKey === null),
      "a viewer sees no canonical player identity or command key",
    );
    const official = await service.state(f.official.id, t, m);
    const goalRow = official.timeline.find((event) => event.kind === "GOAL");
    assert.equal(goalRow?.playerUserId, f.players.home1.id, "an official sees the scorer identity");
    assert.equal(
      goalRow?.commandKey,
      "goal-home-000001",
      "an official sees the command key for receipts",
    );

    // Provisional score comes from goals only; nothing has been written to the fixture row.
    assert.deepEqual(state.score, { home: 1, away: 0 });
    const fixtureRow = await db.tournamentMatch.findUnique({ where: { id: m } });
    assert.equal(
      fixtureRow?.completedAt,
      null,
      "the Referee Board does not write the Tournament result",
    );
    assert.equal(fixtureRow?.homeScore, null);

    // Period transitions: no events at half-time, second half resumes, and full time is an explicit command.
    state = await service.period(f.official.id, t, m, {
      command: "END_FIRST_PERIOD",
      expectedRevision: state.revision,
    });
    assert.equal(state.phase, "HALF_TIME");
    assert.equal(state.clockRunning, false);
    const halfClock = state.clockSeconds;
    f.clock.advance(900);
    assert.equal(
      (await service.state(f.official.id, t, m)).clockSeconds,
      halfClock,
      "the clock is frozen at half-time",
    );
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "GOAL",
        commandKey: "goal-break-000001",
        side: "AWAY",
        playerUserId: null,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_EVENT_NOT_ALLOWED" },
    );
    state = await service.period(f.official.id, t, m, {
      command: "START_SECOND_HALF",
      expectedRevision: state.revision,
    });
    assert.equal(state.periodNumber, 2);
    f.clock.advance(600);
    state = await service.state(f.official.id, t, m);
    assert.equal(state.phase, "SECOND_HALF", "time passing does not finish the match");
    // The official report does not open while play continues.
    await assert.rejects(
      service.submitReport(f.official.id, t, m, { expectedRevision: state.revision }),
      { code: "OFFICIATING_INVALID_TRANSITION" },
      "the report opens at full time",
    );

    // A second-half stoppage is booked to the second half; the first-half total is unchanged.
    state = await service.stoppage(f.official.id, t, m, {
      command: "START",
      expectedRevision: state.revision,
    });
    f.clock.advance(30);
    state = await service.stoppage(f.official.id, t, m, {
      command: "END",
      expectedRevision: state.revision,
    });
    assert.deepEqual(state.stoppageTotals, { firstHalfSeconds: 40, secondHalfSeconds: 30 });

    state = await service.period(f.official.id, t, m, {
      command: "FULL_TIME",
      expectedRevision: state.revision,
    });
    assert.equal(state.phase, "FULL_TIME");
    const finalClock = state.clockSeconds;
    f.clock.advance(5000);
    assert.equal((await service.state(f.official.id, t, m)).clockSeconds, finalClock);

    // After full time, no sporting event can be added.
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "GOAL",
        commandKey: "goal-after-000001",
        side: "HOME",
        playerUserId: null,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_EVENT_NOT_ALLOWED" },
    );

    // Official report: a stranger cannot submit; the active official submits once; a retry with a stale revision after
    // an unknown outcome finds the stored report and stores nothing new; a viewer never sees the report.
    const finalScore = { ...state.score };
    const staleRevision = state.revision;
    await assert.rejects(
      service.submitReport(f.outsider.id, t, m, { expectedRevision: staleRevision }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    const submitted = await service.submitReport(f.official.id, t, m, {
      expectedRevision: staleRevision,
    });
    assert.ok(submitted.report, "the report is stored");
    assert.equal(submitted.report.homeScore, finalScore.home);
    assert.equal(submitted.report.awayScore, finalScore.away);
    assert.equal(submitted.report.eventCount, submitted.timeline.length);
    assert.equal(submitted.report.boardRevision, staleRevision);
    assert.match(submitted.report.factsDigest, /^[0-9a-f]{64}$/);
    const reportRetry = await service.submitReport(f.official.id, t, m, {
      expectedRevision: staleRevision,
    });
    assert.deepEqual(reportRetry.report, submitted.report, "a retry stores nothing new");
    assert.equal(
      (await service.state(f.outsider.id, t, m)).report,
      null,
      "a viewer sees no report",
    );
  } finally {
    await f.cleanup();
  }
});

test("Referee Board off keeps the manual result path; appointments stay refused", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const service = f.board();
    // Referee mode never switched on: the existing organizer result path works exactly as before.
    const recorded = await f.tournaments.recordResult(f.organizer.id, t, m, {
      homeScore: 2,
      awayScore: 1,
    });
    assert.equal(recorded.homeScore, 2);
    // The same guard lets an un-officiated fixture correct its result normally.
    const corrected = await f.tournaments.correctResult(f.organizer.id, t, m, {
      homeScore: 3,
      awayScore: 1,
      reason: "score typo fix",
    });
    assert.equal(corrected.homeScore, 3);
    // Lineup authority is server-derived: only the Team's own manager is offered the freeze.
    const asHome = await f.tournaments.detail(f.homeManager.id, t);
    const asOutsider = await f.tournaments.detail(f.outsider.id, t);
    assert.equal(
      asHome.entries.find((entry) => entry.team?.id === f.teams.home.id)?.canManageLineup,
      true,
    );
    assert.equal(
      asHome.entries.find((entry) => entry.team?.id === f.teams.away.id)?.canManageLineup,
      false,
    );
    assert.ok(asOutsider.entries.every((entry) => entry.canManageLineup === false));
    const state = await service.state(f.organizer.id, t, m);
    assert.equal(state.enabled, false);
    assert.equal(state.phase, "READY");
    assert.equal(state.score.home, 0, "no provisional score is invented when the Board is off");
  } finally {
    await f.cleanup();
  }
});

test("Concurrent commands on one revision: exactly one is recorded, the other is a revision conflict", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const service = f.board();
    await service.setActivation(f.organizer.id, t, m, { enabled: true, expectedRevision: 0 });
    // The organizer officiates their own game: SELF is active at once, with no acceptance step.
    await service.appoint(f.organizer.id, t, m, { mode: "SELF", expectedRevision: 1 });
    await f.tournaments.freezeLineup(f.homeManager.id, t, m, f.match.homeEntryId!, {
      starterUserIds: [f.players.home1.id],
      benchUserIds: [],
    });
    await f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, {
      starterUserIds: [f.players.away1.id],
      benchUserIds: [],
    });
    const prepared = await service.period(f.organizer.id, t, m, preparationCommand(2));
    const kicked = await service.period(f.organizer.id, t, m, {
      command: "KICKOFF",
      expectedRevision: prepared.revision,
    });

    const race = (key: string) =>
      service.recordEvent(f.organizer.id, t, m, {
        kind: "GOAL",
        commandKey: key,
        side: "HOME",
        playerUserId: f.players.home1.id,
        expectedRevision: kicked.revision,
      });
    const results = await Promise.allSettled([race("race-goal-000001"), race("race-goal-000002")]);
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    assert.equal(won.length, 1, "exactly one command wins the revision");
    assert.equal((lost[0]!.reason as { code?: string }).code, "OFFICIATING_REVISION_CONFLICT");

    const stored = await db.officiatingEvent.count({
      where: { officiatingMatch: { tournamentMatchId: m } },
    });
    assert.equal(stored, 1, "the losing command left no event behind");
  } finally {
    await f.cleanup();
  }
});

test("Winner-changing correction is refused once the next fixture is officiated; a score-only correction still works", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const organizer = await db.user.create({ data: {} });
  const managers = await Promise.all([0, 1, 2, 3].map(() => db.user.create({ data: {} })));
  const teams = await Promise.all(
    managers.map((manager, index) =>
      db.team.create({
        data: {
          slug: `ref4-${suffix}-${index}`,
          name: `Team ${index}`,
          createdByUserId: manager.id,
        },
      }),
    ),
  );
  const managerOf = new Map(teams.map((team, index) => [team.id, managers[index]!.id]));
  const tournaments = new TournamentService(
    new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
    tournamentTeamsPort(
      {
        canManageTeamEvents: async (teamId, userId) => managerOf.get(teamId) === userId,
        publicIdentities: async (teamIds) =>
          teams
            .filter((team) => teamIds.includes(team.id))
            .map((team) => ({ id: team.id, name: team.name, badgeUrl: null })),
      },
      db,
    ),
  );
  const tournament = await tournaments.create(organizer.id, {
    name: `Bracket ${suffix}`,
    format: "FIVE_V_FIVE",
    maxTeams: 4,
    timezone: "Africa/Tunis",
  });
  try {
    for (const [index, team] of teams.entries()) {
      await tournaments.register(managers[index]!.id, tournament.id, team.id);
    }
    const detail = await tournaments.detail(organizer.id, tournament.id);
    for (const entry of detail.entries) {
      await tournaments.decide(organizer.id, tournament.id, entry.id, "ACCEPTED");
    }
    await tournaments.start(organizer.id, tournament.id, {});
    const started = await tournaments.detail(organizer.id, tournament.id);
    const semi = started.matches.find((match) => match.round === 1 && match.position === 1)!;
    const final = started.matches.find((match) => match.round === 2)!;
    assert.ok(semi && final, "a four-team bracket has a semifinal and a final");

    await tournaments.recordResult(organizer.id, tournament.id, semi.id, {
      homeScore: 2,
      awayScore: 1,
    });
    const board = new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(tournaments),
      () => new Date("2026-12-13T18:00:00Z"),
      { enabled: true, results: tournamentOfficialResultWriter(tournaments) },
    );
    await board.setActivation(organizer.id, tournament.id, final.id, {
      enabled: true,
      expectedRevision: 0,
    });

    // The final is officiated: flipping the semifinal winner would rewrite an officiated fixture.
    await assert.rejects(
      tournaments.correctResult(organizer.id, tournament.id, semi.id, {
        homeScore: 1,
        awayScore: 2,
        reason: "flip winner",
      }),
      { code: "TOURNAMENT_CORRECTION_BLOCKED" },
    );
    const stored = await db.tournamentMatch.findUniqueOrThrow({ where: { id: semi.id } });
    assert.equal(stored.winnerEntryId, semi.homeEntryId, "the refused correction changed nothing");

    // Same winner, corrected score: the downstream fixture is not touched, so the correction is accepted.
    const kept = await tournaments.correctResult(organizer.id, tournament.id, semi.id, {
      homeScore: 3,
      awayScore: 1,
      reason: "score typo",
    });
    assert.equal(kept.homeScore, 3);
  } finally {
    await db.tournament.delete({ where: { id: tournament.id } }).catch(() => undefined);
    await db.team.deleteMany({ where: { id: { in: teams.map((team) => team.id) } } });
    await db.user.deleteMany({
      where: { id: { in: [organizer.id, ...managers.map((manager) => manager.id)] } },
    });
  }
});

/**
 * Drives a fixture to full time with a separate official (never the organizer), so confirmation is always reviewed
 * by someone other than the person who submitted the report. Returns the revision the board is at.
 */
test("A manual result is refused through the officiation port once the Board has the fixture officiated", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const service = f.board();
    let state = await service.setActivation(f.organizer.id, t, m, {
      enabled: true,
      expectedRevision: 0,
    });
    state = await service.appoint(f.organizer.id, t, m, {
      mode: "APPOINT",
      officialUserId: f.official.id,
      expectedRevision: state.revision,
    });
    await service.respond(f.official.id, t, m, {
      decision: "ACCEPT",
      expectedRevision: state.revision,
    });
    // Tournament asks Officiating through the port; the manual path is refused while the fixture is officiated.
    await assert.rejects(
      f.tournaments.recordResult(f.organizer.id, t, m, { homeScore: 1, awayScore: 0 }),
      { code: "TOURNAMENT_FIXTURE_OFFICIATED" },
    );
    // A cancellation of the whole tournament is refused the same way.
    await assert.rejects(f.tournaments.cancel(f.organizer.id, t), {
      code: "TOURNAMENT_FIXTURE_OFFICIATED",
    });
  } finally {
    await f.cleanup();
  }
});

test("With official confirmation off, tracked activation is refused and the manual result path stays open", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    // The default service has confirmation off: no fixture can be officiated, so no official result can be stranded.
    const service = new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    await assert.rejects(
      service.setActivation(f.organizer.id, t, m, { enabled: true, expectedRevision: 0 }),
      { code: "OFFICIATING_CONFIRMATION_NOT_ENABLED" },
    );
    const state = await service.state(f.organizer.id, t, m);
    assert.equal(state.enabled, false);
    assert.equal(state.viewer.canActivate, false);
    const recorded = await f.tournaments.recordResult(f.organizer.id, t, m, {
      homeScore: 1,
      awayScore: 0,
    });
    assert.equal(recorded.homeScore, 1);
  } finally {
    await f.cleanup();
  }
});

test("Flag off after tracked activation: kickoff is refused, the Board stays READY, and turning it off reopens the result path", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    // Tracked mode is set up while confirmation is on, then the flag is off for the same deployment.
    const on = f.board();
    let state = await on.setActivation(f.organizer.id, t, m, {
      enabled: true,
      expectedRevision: 0,
    });
    state = await on.appoint(f.organizer.id, t, m, {
      mode: "APPOINT",
      officialUserId: f.official.id,
      expectedRevision: state.revision,
    });
    state = await on.respond(f.official.id, t, m, {
      decision: "ACCEPT",
      expectedRevision: state.revision,
    });
    await f.tournaments.freezeLineup(f.homeManager.id, t, m, f.match.homeEntryId!, {
      starterUserIds: [f.players.home1.id],
      benchUserIds: [],
    });
    await f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, {
      starterUserIds: [f.players.away1.id],
      benchUserIds: [],
    });
    const off = new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    await assert.rejects(
      off.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: state.revision }),
      { code: "OFFICIATING_CONFIRMATION_NOT_ENABLED" },
    );
    const unchanged = await off.state(f.organizer.id, t, m);
    assert.equal(unchanged.phase, "READY");
    assert.equal(unchanged.enabled, true);
    assert.equal(unchanged.revision, state.revision);
    // The organizer can still turn tracked mode off; the result path is then open again.
    const released = await off.setActivation(f.organizer.id, t, m, {
      enabled: false,
      expectedRevision: state.revision,
    });
    assert.equal(released.enabled, false);
    const recorded = await f.tournaments.recordResult(f.organizer.id, t, m, {
      homeScore: 2,
      awayScore: 1,
    });
    assert.equal(recorded.homeScore, 2);
  } finally {
    await f.cleanup();
  }
});

async function reachFullTime(
  f: Awaited<ReturnType<typeof setup>>,
  options: {
    level?: boolean;
    foul?: boolean;
    keepRunning?: boolean;
    namedBench?: boolean;
    useSubstitution?: boolean;
  } = {},
) {
  const t = f.tournament.id;
  const m = f.match.id;
  const service = f.board();
  let state = await service.setActivation(f.organizer.id, t, m, {
    enabled: true,
    expectedRevision: 0,
  });
  state = await service.appoint(f.organizer.id, t, m, {
    mode: "APPOINT",
    officialUserId: f.official.id,
    expectedRevision: state.revision,
  });
  state = await service.respond(f.official.id, t, m, {
    decision: "ACCEPT",
    expectedRevision: state.revision,
  });
  await f.tournaments.freezeLineup(f.homeManager.id, t, m, f.match.homeEntryId!, {
    starterUserIds: [f.players.home1.id],
    benchUserIds: options.namedBench ? [f.players.home2.id] : [],
  });
  await f.tournaments.freezeLineup(f.awayManager.id, t, m, f.match.awayEntryId!, {
    starterUserIds: [f.players.away1.id],
    benchUserIds: [],
  });
  state = await service.period(f.official.id, t, m, preparationCommand(state.revision));
  state = await service.period(f.official.id, t, m, {
    command: "KICKOFF",
    expectedRevision: state.revision,
  });
  state = await service.recordEvent(f.official.id, t, m, {
    kind: "GOAL",
    commandKey: "confirm-goal-0001",
    side: "HOME",
    playerUserId: f.players.home1.id,
    expectedRevision: state.revision,
  });
  if (options.foul) {
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "FOUL",
      commandKey: "confirm-foul-0001",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: state.revision,
    });
  }
  if (options.level) {
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "GOAL",
      commandKey: "confirm-goal-0002",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: state.revision,
    });
  }
  if (options.useSubstitution) {
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "SUB",
      commandKey: "use-frozen-sub-entitlement",
      side: "HOME",
      playerUserId: f.players.home1.id,
      incomingUserId: f.players.home2.id,
      expectedRevision: state.revision,
    });
  }
  state = await service.period(f.official.id, t, m, {
    command: "END_FIRST_PERIOD",
    expectedRevision: state.revision,
  });
  state = await service.period(f.official.id, t, m, {
    command: "START_SECOND_HALF",
    expectedRevision: state.revision,
  });
  if (options.keepRunning) return state;
  state = await service.period(f.official.id, t, m, {
    command: "FULL_TIME",
    expectedRevision: state.revision,
  });
  assert.equal(state.phase, "FULL_TIME");
  return state;
}

test("stoppage reasons stay bound to one interval through revision and ordered device replay", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const service = f.board();
    let state = await reachFullTime(f, { keepRunning: true });
    const session = await prepareTestDeviceRecording(
      service,
      f.official.id,
      t,
      m,
      "0d441fb9-8aed-4e41-b878-ddeedbb68771",
      f.clock.now().toISOString(),
    );
    let acceptedSequence = 0;

    const buildReplay = (
      sequence: number,
      idempotencyKey: string,
      payload: OfficiatingStoppage,
    ) => {
      const command = { kind: "STOPPAGE" as const, payload };
      return {
        epoch: session.epoch,
        token: session.token,
        sequence,
        idempotencyKey,
        payloadDigest: devicePayloadDigest(command),
        recordedAt: f.clock.now().toISOString(),
        command,
      };
    };
    const replay = async (payload: OfficiatingStoppage, key: string) => {
      const sequence = acceptedSequence + 1;
      const request = buildReplay(sequence, key, {
        ...payload,
        expectedRevision: state.revision,
      } as OfficiatingStoppage);
      state = await service.replayDeviceCommand(f.official.id, t, m, request);
      acceptedSequence = sequence;
      return request;
    };

    const beforeInvalid = await service.state(f.official.id, t, m);
    assert.equal(
      officiatingStoppageSchema.safeParse({
        command: "SET_REASON",
        expectedRevision: state.revision,
        stoppageId: "0d441fb9-8aed-4e41-b878-ddeedbb68772",
        reason: "FIGHTING",
        commandKey: "invalid-stoppage-reason-key",
      }).success,
      false,
    );

    const started = await replay(
      { command: "START", commandKey: "stoppage-start-0001", expectedRevision: state.revision },
      "stoppage-device-start-0001",
    );
    assert.ok(state.stoppage, "reasonless START immediately starts the canonical stopwatch");
    const firstId = state.stoppage!.id;
    assert.match(firstId, /^[0-9a-f-]{36}$/i, "the server returns the stoppage identity");
    assert.equal(state.stoppage!.reason, null);
    assert.equal(state.stoppage!.periodNumber, 2);

    const afterStart = await service.state(f.official.id, t, m);
    const boardId = (
      await db.officiatingMatch.findUniqueOrThrow({
        where: { tournamentMatchId: m },
        select: { id: true },
      })
    ).id;
    const refusalRevision = (
      await db.officiatingMatch.findUniqueOrThrow({ where: { id: boardId } })
    ).revision;
    await assert.rejects(
      service.stoppage(f.outsider.id, t, m, {
        command: "SET_REASON",
        stoppageId: firstId,
        reason: "INJURY",
        commandKey: "unauthorized-reason-0001",
        expectedRevision: afterStart.revision,
      }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    await assert.rejects(
      service.stoppage(f.official.id, t, m, {
        command: "SET_REASON",
        stoppageId: firstId,
        reason: "INJURY",
        commandKey: "stale-reason-command-0001",
        expectedRevision: afterStart.revision - 1,
      }),
      { code: "OFFICIATING_REVISION_CONFLICT" },
    );

    const wrongIdentity = buildReplay(acceptedSequence + 1, "stoppage-device-wrong-id-01", {
      command: "SET_REASON",
      stoppageId: "0d441fb9-8aed-4e41-b878-ddeedbb68772",
      reason: "INJURY",
      commandKey: "wrong-stoppage-reason-01",
      expectedRevision: state.revision,
    });
    await assert.rejects(service.replayDeviceCommand(f.official.id, t, m, wrongIdentity), {
      code: "OFFICIATING_STOPPAGE_CONFLICT",
    });
    assert.equal(
      (await db.officiatingMatch.findUniqueOrThrow({ where: { id: boardId } })).revision,
      refusalRevision,
      "unauthorized, stale and wrong-identity requests make no board writes",
    );
    assert.equal(
      (await db.officiatingDeviceRecording.findUniqueOrThrow({ where: { id: session.epoch } }))
        .lastAcceptedSequence,
      acceptedSequence,
      "refused replay is not acknowledged as accepted",
    );

    const attachPayload: OfficiatingStoppage = {
      command: "SET_REASON",
      stoppageId: firstId,
      reason: "INJURY",
      commandKey: "stoppage-reason-command-01",
      expectedRevision: state.revision,
    };
    const attachedRequest = await replay(attachPayload, "stoppage-device-reason-0001");
    assert.equal(state.stoppage?.id, firstId);
    assert.equal(state.stoppage?.reason, "INJURY");

    const activeRow = await db.officiatingStoppage.findUniqueOrThrow({ where: { id: firstId } });
    assert.equal(activeRow.reason, "INJURY");
    assert.equal(activeRow.endedAt, null);
    assert.equal(await db.officiatingStoppage.count({ where: { officiatingMatchId: boardId } }), 1);

    const sameRetry = await service.replayDeviceCommand(f.official.id, t, m, attachedRequest);
    assert.equal(sameRetry.stoppage?.reason, "INJURY");
    assert.equal(await db.officiatingStoppage.count({ where: { officiatingMatchId: boardId } }), 1);
    await assert.rejects(
      service.replayDeviceCommand(f.official.id, t, m, {
        ...attachedRequest,
        payloadDigest: devicePayloadDigest({
          ...attachedRequest.command,
          payload: { ...attachedRequest.command.payload, reason: "OTHER" },
        }),
      }),
      { code: "OFFICIATING_DEVICE_CONFLICT" },
    );

    const clockBeforeReasonChange = await db.officiatingMatch.findUniqueOrThrow({
      where: { id: boardId },
    });
    const stateBeforeReasonChange = await service.state(f.official.id, t, m);
    const changedReason = await replay(
      {
        command: "SET_REASON",
        stoppageId: firstId,
        reason: "TIME_WASTING",
        commandKey: "stoppage-reason-command-02",
        expectedRevision: state.revision,
      },
      "stoppage-device-reason-0002",
    );
    assert.equal(state.stoppage?.reason, "TIME_WASTING");
    assert.equal(state.clockSeconds, stateBeforeReasonChange.clockSeconds);
    assert.equal(state.stoppage?.elapsedSeconds, stateBeforeReasonChange.stoppage?.elapsedSeconds);
    assert.deepEqual(state.stoppageTotals, stateBeforeReasonChange.stoppageTotals);
    const clockAfterReasonChange = await db.officiatingMatch.findUniqueOrThrow({
      where: { id: boardId },
    });
    assert.equal(
      clockAfterReasonChange.stoppageStartedAt?.getTime(),
      clockBeforeReasonChange.stoppageStartedAt?.getTime(),
    );
    assert.equal(
      clockAfterReasonChange.periodStartedAt?.getTime(),
      clockBeforeReasonChange.periodStartedAt?.getTime(),
    );
    assert.equal(
      clockAfterReasonChange.elapsedBeforePeriodSeconds,
      clockBeforeReasonChange.elapsedBeforePeriodSeconds,
    );
    assert.equal(
      clockAfterReasonChange.firstHalfStoppageSeconds,
      clockBeforeReasonChange.firstHalfStoppageSeconds,
    );
    assert.equal(
      clockAfterReasonChange.secondHalfStoppageSeconds,
      clockBeforeReasonChange.secondHalfStoppageSeconds,
    );
    await assert.rejects(
      service.stoppage(f.official.id, t, m, {
        command: "SET_REASON",
        stoppageId: firstId,
        reason: "OTHER",
        commandKey: "stoppage-reason-command-01",
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_INVALID_TRANSITION" },
      "a reused command key cannot carry changed reason content",
    );
    assert.equal(
      (await db.officiatingMatch.findUniqueOrThrow({ where: { id: boardId } })).revision,
      state.revision,
      "a changed retry payload is refused without a board write",
    );

    f.clock.advance(12);
    state = await service.state(f.official.id, t, m);
    await replay(
      {
        command: "END",
        stoppageId: firstId,
        commandKey: "stoppage-end-command-001",
        expectedRevision: state.revision,
      },
      "stoppage-device-end-0001",
    );
    assert.equal(state.stoppage, null);
    const closed = await db.officiatingStoppage.findUniqueOrThrow({ where: { id: firstId } });
    assert.equal(closed.reason, "TIME_WASTING");
    assert.equal(closed.elapsedSeconds, 12);
    assert.equal(closed.endedAt?.getTime(), f.clock.now().getTime());
    assert.equal(
      state.stoppageHistory?.find((item) => item.id === firstId)?.reason,
      "TIME_WASTING",
    );

    const closedLateReason = buildReplay(acceptedSequence + 1, "stoppage-device-late-closed-01", {
      command: "SET_REASON",
      stoppageId: firstId,
      reason: "DISCIPLINE",
      commandKey: "late-closed-stoppage-reason",
      expectedRevision: state.revision,
    });
    await assert.rejects(service.replayDeviceCommand(f.official.id, t, m, closedLateReason), {
      code: "OFFICIATING_STOPPAGE_CONFLICT",
    });

    await replay(
      {
        command: "START",
        reason: "SUBSTITUTION",
        commandKey: "stoppage-start-0002",
        expectedRevision: state.revision,
      },
      "stoppage-device-start-0002",
    );
    const secondId = state.stoppage!.id;
    assert.notEqual(secondId, firstId);
    const detachedReason = buildReplay(acceptedSequence + 1, "stoppage-device-detached-01", {
      command: "SET_REASON",
      stoppageId: firstId,
      reason: "DISCIPLINE",
      commandKey: "detached-stoppage-reason-01",
      expectedRevision: state.revision,
    });
    await assert.rejects(service.replayDeviceCommand(f.official.id, t, m, detachedReason), {
      code: "OFFICIATING_STOPPAGE_CONFLICT",
    });
    assert.equal(state.stoppage?.id, secondId);
    assert.equal(state.stoppage?.reason, "SUBSTITUTION");
    assert.equal(
      (await db.officiatingStoppage.findUniqueOrThrow({ where: { id: firstId } })).reason,
      "TIME_WASTING",
    );

    // The other allowed values also persist at START and survive END on their own server-issued interval IDs.
    await replay(
      {
        command: "END",
        stoppageId: state.stoppage!.id,
        commandKey: "stoppage-end-second-0001",
        expectedRevision: state.revision,
      },
      "stoppage-device-end-second-0001",
    );
    for (const [index, reason] of (["INJURY", "DISCIPLINE", "OTHER"] as const).entries()) {
      const opened = await replay(
        {
          command: "START",
          reason,
          commandKey: `stoppage-start-reason-${index}`,
          expectedRevision: state.revision,
        },
        `stoppage-device-start-reason-${index}`,
      );
      void opened;
      const id = state.stoppage!.id;
      assert.equal(state.stoppage?.reason, reason);
      const end = await replay(
        {
          command: "END",
          stoppageId: id,
          commandKey: `stoppage-end-reason-${index}`,
          expectedRevision: state.revision,
        },
        `stoppage-device-end-reason-${index}`,
      );
      void end;
      assert.equal(state.stoppageHistory?.find((item) => item.id === id)?.reason, reason);
    }

    const reloaded = await service.state(f.official.id, t, m);
    assert.equal(reloaded.stoppageHistory?.length, 5);
    assert.deepEqual(
      new Set(reloaded.stoppageHistory?.map((item) => item.reason).filter(Boolean)),
      new Set(["INJURY", "TIME_WASTING", "SUBSTITUTION", "DISCIPLINE", "OTHER"]),
    );
    assert.equal((await service.state(f.official.id, t, m)).stoppageHistory?.length, 5);
    assert.equal(
      (await db.officiatingDeviceRecording.findUniqueOrThrow({ where: { id: session.epoch } }))
        .lastAcceptedSequence,
      acceptedSequence,
    );
    assert.equal(started.sequence, 1);
    assert.equal(changedReason.sequence, 3);
    assert.equal(beforeInvalid.stoppageHistory?.length, 0);
  } finally {
    await f.cleanup();
  }
});

/** The board with report confirmation switched on, writing into the real Tournament service. */
function confirmingBoard(f: Awaited<ReturnType<typeof setup>>, enabled = true) {
  return new RefereeBoardService(
    new PrismaRefereeBoardStore(db),
    tournamentRefereeFixturePort(f.tournaments),
    f.clock.now,
    { enabled, results: tournamentOfficialResultWriter(f.tournaments) },
  );
}

test("Disabling new tracked matches keeps a started fixture's report review open to its organizer", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const full = await reachFullTime(f);
    // Deployment flag now off: no new tracked fixture can start, but this one was kicked off under confirmation.
    const off = new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
      { enabled: false, results: tournamentOfficialResultWriter(f.tournaments) },
    );
    const submitted = await off.submitReport(f.official.id, t, m, {
      expectedRevision: full.revision,
    });
    const digest = submitted.report!.factsDigest;
    const organizerView = await off.state(f.organizer.id, t, m);
    assert.equal(organizerView.viewer.canReviewReport, false);
    assert.equal(
      organizerView.viewer.canActivate,
      false,
      "no new tracked fixture can be turned on",
    );
    await off.returnReport(f.organizer.id, t, m, {
      factsDigest: digest,
      reason: "Recheck the first goal",
    });
    const resubmitted = await off.submitReport(f.official.id, t, m, {
      expectedRevision: full.revision,
    });
    const redigest = resubmitted.report!.factsDigest;
    await off.confirmReport(f.organizer.id, t, m, { factsDigest: redigest });
    const stored = await db.officiatingReport.findFirst({
      where: { officiatingMatch: { tournamentMatchId: m } },
      select: { status: true },
    });
    assert.equal(stored?.status, "CONFIRMED");
    assert.equal(
      await db.tournamentMatchResultRevision.count({ where: { matchId: m, source: "OFFICIAL" } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test("Return, resubmit and confirm: the organizer applies the official result once, with facts and history", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const full = await reachFullTime(f);
    const reporter = f.board();
    const board = confirmingBoard(f);

    const submitted = await reporter.submitReport(f.official.id, t, m, {
      expectedRevision: full.revision,
    });
    const firstDigest = submitted.report!.factsDigest;

    // Only the organizer reviews. An official cannot return or confirm their own report.
    await assert.rejects(
      board.returnReport(f.official.id, t, m, { factsDigest: firstDigest, reason: "Looks wrong" }),
      { code: "OFFICIATING_FORBIDDEN" },
    );

    const returned = await board.returnReport(f.organizer.id, t, m, {
      factsDigest: firstDigest,
      reason: "Recheck the first goal",
    });
    assert.equal(returned.report?.status, "RETURNED");
    assert.equal(returned.report?.returnReason, "Recheck the first goal");
    assert.equal(returned.viewer.canReviewReport, false);
    await assert.rejects(board.confirmReport(f.organizer.id, t, m, { factsDigest: firstDigest }), {
      code: "OFFICIATING_INVALID_TRANSITION",
    });

    // The official resubmits in place, against the current board revision. The reason clears; history keeps it.
    const resubmitted = await reporter.submitReport(f.official.id, t, m, {
      expectedRevision: returned.revision,
    });
    assert.equal(resubmitted.report?.status, "SUBMITTED");
    assert.equal(resubmitted.report?.returnReason, null);
    assert.deepEqual(
      resubmitted.report?.history.map((step) => step.action),
      ["SUBMITTED", "RETURNED", "RESUBMITTED"],
    );
    const digest = resubmitted.report!.factsDigest;

    // A confirmation that names a digest the organizer did not review is refused and changes nothing.
    await assert.rejects(
      board.confirmReport(f.organizer.id, t, m, { factsDigest: "0".repeat(64) }),
      { code: "OFFICIATING_REVISION_CONFLICT" },
    );

    const confirmed = await board.confirmReport(f.organizer.id, t, m, { factsDigest: digest });
    assert.equal(confirmed.report?.status, "CONFIRMED");
    assert.ok(confirmed.report?.confirmedAt, "the confirmation time is recorded");
    assert.equal(confirmed.report?.history.at(-1)?.action, "CONFIRMED");

    // Replaying the confirmation is harmless: no second result, no second fact set.
    const replay = await board.confirmReport(f.organizer.id, t, m, { factsDigest: digest });
    assert.equal(replay.report?.status, "CONFIRMED");

    const detail = await f.tournaments.detail(f.organizer.id, t);
    const match = detail.matches.find((candidate) => candidate.id === m)!;
    assert.equal(match.homeScore, 1);
    assert.equal(match.awayScore, 0);
    assert.equal(match.winnerEntryId, f.match.homeEntryId);
    assert.equal(
      await db.tournamentMatchResultRevision.count({ where: { matchId: m, source: "OFFICIAL" } }),
      1,
      "one official revision",
    );

    // Facts: each lineup player once, and the referee once with no player facts.
    const facts = await db.tournamentConfirmedFact.findMany({ where: { tournamentMatchId: m } });
    assert.equal(facts.length, 3);
    const scorer = facts.find((fact) => fact.userId === f.players.home1.id)!;
    assert.equal(scorer.role, "PLAYER");
    assert.equal(scorer.goals, 1);
    assert.equal(scorer.appearance, true);
    assert.ok(facts.some((fact) => fact.userId === f.official.id && fact.role === "REFEREE"));

    // The official result is Tournament's own: a manual correction is refused while the Board is enabled.
    await assert.rejects(
      f.tournaments.correctResult(f.organizer.id, t, m, {
        homeScore: 0,
        awayScore: 1,
        reason: "manual correction",
      }),
      { code: "TOURNAMENT_FIXTURE_OFFICIATED" },
    );

    // Projection reads are self-only.
    await assert.rejects(f.tournaments.confirmedFactsForUser(f.players.home1.id, f.outsider.id), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    const mine = await f.tournaments.confirmedFactsForUser(f.players.home1.id, f.players.home1.id);
    assert.equal(mine.length, 1);
    assert.equal(mine[0]!.goals, 1);
  } finally {
    await f.cleanup();
  }
});

test("A lost result acknowledgement leaves the report retryable and replay adds no result or facts", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const full = await reachFullTime(f);
    const submitted = await f
      .board()
      .submitReport(f.official.id, t, m, { expectedRevision: full.revision });
    const results = tournamentOfficialResultWriter(f.tournaments);
    const acknowledgementLost = Object.assign(new Error("Result acknowledgement lost"), {
      code: "TOURNAMENT_CONNECTION_LOST",
    });
    const board = new RefereeBoardService(
      new PrismaRefereeBoardStore(db),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
      {
        enabled: true,
        results: {
          ...results,
          async apply(input) {
            await results.apply(input);
            throw acknowledgementLost;
          },
        },
      },
    );
    const confirmation = { factsDigest: submitted.report!.factsDigest };
    await assert.rejects(board.confirmReport(f.organizer.id, t, m, confirmation), {
      code: acknowledgementLost.code,
    });
    assert.equal((await board.state(f.organizer.id, t, m)).report?.status, "CONFIRMING");
    const confirmed = await confirmingBoard(f).confirmReport(f.organizer.id, t, m, confirmation);
    assert.equal(confirmed.report?.status, "CONFIRMED");
    assert.equal(
      await db.tournamentMatchResultRevision.count({ where: { matchId: m, source: "OFFICIAL" } }),
      1,
    );
    const reportRef = (await db.officiatingReport.findFirst({
      where: { officiatingMatch: { tournamentMatchId: m } },
      select: { id: true },
    }))!.id;

    const before = await db.tournamentConfirmedFact.count({ where: { tournamentMatchId: m } });
    await f.tournaments.applyOfficialResult({
      tournamentId: t,
      matchId: m,
      result: { homeScore: 1, awayScore: 0 },
      reportRef,
      recordedByUserId: f.organizer.id,
      facts: [],
    });
    assert.equal(
      await db.tournamentConfirmedFact.count({ where: { tournamentMatchId: m } }),
      before,
    );
    assert.equal(
      await db.tournamentMatchResultRevision.count({ where: { matchId: m, source: "OFFICIAL" } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test("A level knockout result is refused at confirmation, returns the report to SUBMITTED, and nothing is applied", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const full = await reachFullTime(f, { level: true });
    const board = confirmingBoard(f);
    // Exercise a legacy full-time board that predates the persisted decision stage.
    await db.officiatingMatch.update({
      where: { tournamentMatchId: m },
      data: { knockoutDecisionDeadlineAt: null },
    });
    const submitted = await board.submitReport(f.official.id, t, m, {
      expectedRevision: full.revision,
    });
    const digest = submitted.report!.factsDigest;
    // Tournament needs a winner and no penalty outcome is in the report, so the refusal is Tournament's own rule.
    await assert.rejects(board.confirmReport(f.organizer.id, t, m, { factsDigest: digest }), {
      code: "TOURNAMENT_RESULT_INVALID",
    });
    // The refusal must not strand the report in CONFIRMING: it is back in SUBMITTED and the retry is refused the same way.
    const stored = await db.officiatingReport.findFirst({
      where: { officiatingMatch: { tournamentMatchId: m } },
      select: { status: true },
    });
    assert.equal(stored?.status, "SUBMITTED");
    await assert.rejects(board.confirmReport(f.organizer.id, t, m, { factsDigest: digest }), {
      code: "TOURNAMENT_RESULT_INVALID",
    });
    assert.equal(
      await db.tournamentMatchResultRevision.count({ where: { matchId: m, source: "OFFICIAL" } }),
      0,
    );
    assert.equal(await db.tournamentConfirmedFact.count({ where: { tournamentMatchId: m } }), 0);
  } finally {
    await f.cleanup();
  }
});

test("Confirmed fouls: attributed per player, a confirmed zero is recorded, an untracked player has no row", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const full = await reachFullTime(f, { foul: true });
    const board = confirmingBoard(f);
    const submitted = await board.submitReport(f.official.id, t, m, {
      expectedRevision: full.revision,
    });
    await board.confirmReport(f.organizer.id, t, m, { factsDigest: submitted.report!.factsDigest });
    const rows = await db.tournamentConfirmedFact.findMany({
      where: { tournamentMatchId: m },
      select: { userId: true, role: true, appearance: true, goals: true, fouls: true },
    });
    const byUser = new Map(rows.map((row) => [row.userId, row]));
    // The away starter committed the one foul; the home starter held a confirmed zero.
    assert.equal(byUser.get(f.players.away1.id)?.fouls, 1);
    assert.equal(byUser.get(f.players.home1.id)?.fouls, 0);
    assert.equal(byUser.get(f.players.home1.id)?.appearance, true);
    // A player outside the confirmed lineup has no fact row: they did not feature. The fixture-level signal for
    // "untracked" is the absence of every row for the match, not a missing player row.
    assert.equal(byUser.get(f.players.home2.id), undefined);
    // The self-only projection carries the same count to the person it belongs to.
    const mine = await f.tournaments.confirmedFactsForUser(f.players.away1.id, f.players.away1.id);
    assert.equal(mine.find((fact) => fact.tournamentMatchId === m)?.fouls, 1);
  } finally {
    await f.cleanup();
  }
});

test("Identical official replays racing under the Tournament lock all succeed, with one revision and no duplicate facts", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const input = {
      tournamentId: t,
      matchId: m,
      result: { homeScore: 1, awayScore: 0 },
      reportRef: "report-replay-race-0001",
      recordedByUserId: f.organizer.id,
      facts: [],
    };
    // Three identical applications at once: the first writes, the others must replay the stored result, not fail.
    const settled = await Promise.allSettled([
      f.tournaments.applyOfficialResult(input),
      f.tournaments.applyOfficialResult(input),
      f.tournaments.applyOfficialResult(input),
    ]);
    assert.deepEqual(
      settled.map((outcome) => outcome.status),
      ["fulfilled", "fulfilled", "fulfilled"],
      JSON.stringify(
        settled.map((outcome) => (outcome.status === "rejected" ? String(outcome.reason) : "ok")),
      ),
    );
    assert.equal(
      await db.tournamentMatchResultRevision.count({
        where: { matchId: m, officialReportRef: input.reportRef },
      }),
      1,
    );
    // This single fixture is the final: the first apply completed the tournament, and a later replay still succeeds.
    const tournament = await db.tournament.findUnique({
      where: { id: t },
      select: { status: true },
    });
    assert.equal(tournament?.status, "COMPLETED");
    await f.tournaments.applyOfficialResult(input);
    assert.equal(
      await db.tournamentMatchResultRevision.count({
        where: { matchId: m, officialReportRef: input.reportRef },
      }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test("A Referee Board belongs to exactly one context, enforced by the database", async () => {
  // Neither context: refused by OfficiatingMatch_context_check.
  await assert.rejects(
    () => db.officiatingMatch.create({ data: {} }),
    /OfficiatingMatch_context_check/,
  );
  // A TeamGame that does not exist: refused by the real foreign key, not by application code.
  await assert.rejects(
    () =>
      db.officiatingMatch.create({
        data: { teamGameId: `missing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` },
      }),
    /OfficiatingMatch_teamGameId_fkey/,
  );
  // Both contexts at once: refused by the same check.
  await assert.rejects(
    () =>
      db.officiatingMatch.create({
        data: {
          tournamentMatchId: `missing-${Date.now()}`,
          teamGameId: `missing-${Date.now()}`,
        },
      }),
    /OfficiatingMatch_context_check|OfficiatingMatch_tournamentMatchId_fkey|OfficiatingMatch_teamGameId_fkey/,
  );
});

test("automatic Tournament final whistle resolves knockout ties with current match stats before sealing", async () => {
  for (const [competition, level] of [
    ["LEAGUE", true],
    ["KNOCKOUT", false],
    ["KNOCKOUT", true],
  ] as const) {
    const f = await setup(competition);
    try {
      await reachFullTime(f, { level, foul: true, keepRunning: true });
      const board = await db.officiatingMatch.findUniqueOrThrow({
        where: { tournamentMatchId: f.match.id },
      });
      const deadline = board.operationalDeadlineAt!;
      assert.equal(await expireRefereeBoards(db, deadline), 1);
      let closed = await f.board().state(f.official.id, f.tournament.id, f.match.id);
      assert.equal(closed.phase, "FULL_TIME");
      assert.equal(closed.clockRunning, false);
      assert.equal(closed.timedOutAt, deadline.toISOString());
      assert.equal(closed.score.home, 1);
      assert.equal(closed.score.away, level ? 1 : 0);
      if (competition === "KNOCKOUT" && level) {
        const service = new RefereeBoardService(
          createTournamentBoardStore(
            db,
            new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
          ),
          tournamentRefereeFixturePort(f.tournaments),
          f.clock.now,
        );
        await assert.rejects(
          service.period(f.official.id, f.tournament.id, f.match.id, {
            command: "START_EXTRA_TIME",
            expectedRevision: closed.revision,
          }),
          { code: "OFFICIATING_INVALID_TRANSITION" },
          "the automatic 180-minute whistle cannot be used to reopen live play",
        );
        assert.equal(closed.report, null);
        assert.equal(closed.reviewDeadlineAt, null);
        const decisionEnd = new Date(closed.knockoutDecisionDeadlineAt!);
        assert.equal(decisionEnd.getTime(), deadline.getTime() + 15 * 60_000);
        await assert.rejects(
          f.board().submitReport(f.official.id, f.tournament.id, f.match.id, {
            expectedRevision: closed.revision,
          }),
          { code: "OFFICIATING_INVALID_TRANSITION" },
        );
        assert.equal(await expireRefereeBoards(db, new Date(decisionEnd.getTime() - 1)), 0);
        assert.equal(await expireRefereeBoards(db, decisionEnd), 1);
        closed = await f.board().state(f.official.id, f.tournament.id, f.match.id);
      }
      assert.equal(closed.report?.status, "SUBMITTED");
      const reviewEnd = new Date(closed.reviewDeadlineAt!);
      const read = () => db.tournamentMatch.findUniqueOrThrow({ where: { id: f.match.id } });
      assert.equal((await read()).completedAt, null);
      await assert.rejects(
        f.tournaments.recordResult(f.organizer.id, f.tournament.id, f.match.id, {
          homeScore: 3,
          awayScore: 0,
        }),
        /officiat/i,
      );
      assert.equal(await expireRefereeBoards(db, reviewEnd), 1);
      const match = await read();
      assert.ok(match.completedAt);
      assert.equal(
        match.winnerEntryId,
        competition === "LEAGUE" && level ? null : f.match.homeEntryId,
      );
      if (competition === "KNOCKOUT" && level) {
        assert.equal(match.advancementMethod, "ADVANCEMENT_BETTER_STATS");
        assert.equal(closed.report?.advancement?.method, "ADVANCEMENT_BETTER_STATS");
        const tournament = await db.tournament.findUniqueOrThrow({
          where: { id: f.tournament.id },
        });
        assert.equal(tournament.championEntryId, f.match.homeEntryId);
      }
      assert.equal(match.homePenalties, null);
      assert.equal(match.awayPenalties, null);
      assert.equal(await expireRefereeBoards(db, deadline), 0);
    } finally {
      await f.cleanup();
    }
  }
});

test("manual tied knockout whistle waits for the decision deadline and coin toss seals through Tournament", async () => {
  const f = await setup("KNOCKOUT");
  try {
    const state = await reachFullTime(f, { level: true });
    assert.equal(state.report, null);
    const decisionDeadline = new Date(state.knockoutDecisionDeadlineAt!);
    const read = () => db.tournamentMatch.findUniqueOrThrow({ where: { id: f.match.id } });
    const pendingBoard = await db.officiatingMatch.findUniqueOrThrow({
      where: { tournamentMatchId: f.match.id },
    });
    assert.equal(pendingBoard.knockoutDecisionDeadlineAt?.getTime(), decisionDeadline.getTime());
    assert.equal(await expireRefereeBoards(db, new Date(decisionDeadline.getTime() - 1)), 0);
    assert.equal((await read()).completedAt, null);
    assert.equal(await expireRefereeBoards(db, decisionDeadline), 1);
    const decided = await f.board().state(f.official.id, f.tournament.id, f.match.id);
    assert.equal(decided.score.home, 1);
    assert.equal(decided.score.away, 1);
    assert.equal(decided.report?.advancement?.method, "ADVANCEMENT_COIN_TOSS");
    const reviewDeadline = new Date(decided.reviewDeadlineAt!);
    assert.equal(await expireRefereeBoards(db, reviewDeadline), 1);
    const result = await read();
    assert.equal(result.homeScore, 1);
    assert.equal(result.awayScore, 1);
    assert.equal(result.homePenalties, null);
    assert.equal(result.awayPenalties, null);
    assert.equal(result.advancementMethod, "ADVANCEMENT_COIN_TOSS");
    assert.ok([f.match.homeEntryId, f.match.awayEntryId].includes(result.winnerEntryId));
    const tournament = await db.tournament.findUniqueOrThrow({ where: { id: f.tournament.id } });
    assert.equal(tournament.championEntryId, result.winnerEntryId);
  } finally {
    await f.cleanup();
  }
});

test("only the assigned referee can announce a knockout winner, and sealing preserves the drawn score", async () => {
  const f = await setup("KNOCKOUT");
  try {
    const pending = await reachFullTime(f, { level: true });
    const t = f.tournament.id;
    const m = f.match.id;
    const service = new RefereeBoardService(
      createTournamentBoardStore(
        db,
        new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
      ),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    const request = { command: "ANNOUNCE_WINNER", expectedRevision: pending.revision };
    assert.equal(officiatingPeriodSchema.safeParse(request).success, false);
    const decision = officiatingPeriodSchema.parse({
      ...request,
      announcement: { winnerSide: "AWAY", reason: "OFFICIAL_COIN_TOSS" },
    });
    await assert.rejects(service.period(f.organizer.id, t, m, decision), /active official/i);
    const result = await service.period(f.official.id, t, m, decision);
    assert.equal(result.report?.advancement?.method, "ADVANCEMENT_REFEREE_DECISION");
    assert.equal(result.report?.advancement?.evidence.reason, "OFFICIAL_COIN_TOSS");
    assert.equal(result.report?.advancement?.winnerSide, "AWAY");
    const historyCount = result.report!.history.length;
    const replayed = await service.period(f.official.id, t, m, decision);
    assert.equal(replayed.revision, result.revision);
    assert.equal(replayed.report?.history.length, historyCount);
    const changedDecision = officiatingPeriodSchema.parse({
      ...request,
      announcement: { winnerSide: "HOME", reason: "FORFEIT_WALKOVER" },
    });
    await assert.rejects(service.period(f.official.id, t, m, changedDecision), {
      code: "OFFICIATING_INVALID_TRANSITION",
    });
    assert.equal(await expireRefereeBoards(db, new Date(pending.knockoutDecisionDeadlineAt!)), 0);
    const read = () => db.tournamentMatch.findUniqueOrThrow({ where: { id: m } });
    assert.equal((await read()).completedAt, null);
    await service.period(f.official.id, t, m, {
      command: "SEAL_REPORT",
      expectedRevision: result.revision,
    });
    const official = await read();
    assert.equal(official.homeScore, 1);
    assert.equal(official.awayScore, 1);
    assert.equal(official.winnerEntryId, f.match.awayEntryId);
    assert.equal(official.advancementMethod, "ADVANCEMENT_REFEREE_DECISION");
  } finally {
    await f.cleanup();
  }
});

test("knockout rules are frozen at kickoff and existing knockout decisions remain available", async () => {
  const f = await setup("KNOCKOUT", { halfDurationMinutes: 7, mode: "GOLDEN_GOAL" });
  try {
    const original = {
      halfDurationMinutes: 7,
      halfTimeMinutes: 5,
      mode: "GOLDEN_GOAL",
      additionalSubstitution: false,
      shootoutInitialKicks: 5,
    };
    assert.deepEqual(f.tournament.extraTime, original);
    const live = await reachFullTime(f, { level: true, keepRunning: true });
    assert.deepEqual(live.rules?.extraTime, original);
    await db.tournament.update({
      where: { id: f.tournament.id },
      data: { extraTimeRules: { ...original, halfDurationMinutes: 12 } },
    });
    const full = await f.board().period(f.official.id, f.tournament.id, f.match.id, {
      command: "FULL_TIME",
      expectedRevision: live.revision,
    });
    assert.deepEqual(full.rules?.extraTime, original);
    assert.deepEqual(full.score, { home: 1, away: 1 });
    assert.ok(full.knockoutDecisionDeadlineAt);
  } finally {
    await f.cleanup();
  }
});

test("standard extra time extends the deadline once and preserves the match score and period history", async () => {
  const f = await setup("KNOCKOUT", { halfDurationMinutes: 5 });
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const service = new RefereeBoardService(
      createTournamentBoardStore(
        db,
        new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
      ),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    const pending = await reachFullTime(f, { level: true });
    const read = () => db.officiatingMatch.findUniqueOrThrow({ where: { tournamentMatchId: m } });
    const before = await read();
    assert.equal(pending.viewer.canStartExtraTime, true);
    const start = { command: "START_EXTRA_TIME", expectedRevision: pending.revision } as const;
    await assert.rejects(service.period(f.organizer.id, t, m, start), /active official/i);
    const live = await service.period(f.official.id, t, m, start);
    assert.equal(live.phase, "ET_FIRST_HALF");
    assert.equal(live.periodNumber, 3);
    const deadline = (await read()).operationalDeadlineAt!;
    assert.equal(deadline.getTime() - before.operationalDeadlineAt!.getTime(), 40 * 60_000);
    await assert.rejects(service.period(f.official.id, t, m, start));
    assert.deepEqual((await read()).operationalDeadlineAt, deadline);
    const afterGoal = await service.recordEvent(f.official.id, t, m, {
      kind: "GOAL",
      commandKey: "extra-time-standard-goal",
      side: "HOME",
      playerUserId: f.players.home1.id,
      expectedRevision: live.revision,
    });
    assert.equal(afterGoal.phase, "ET_FIRST_HALF");
    assert.deepEqual(afterGoal.score, { home: 2, away: 1 });
    const endFirst = { command: "END_FIRST_PERIOD", expectedRevision: afterGoal.revision } as const;
    await assert.rejects(service.period(f.official.id, t, m, endFirst), /has not finished/i);
    f.clock.advance(300);
    const half = await service.period(f.official.id, t, m, endFirst);
    assert.equal(half.phase, "ET_HALF_TIME");
    assert.equal(half.clockRunning, false);
    f.clock.advance(300);
    assert.equal(await expireRefereeBoards(db, f.clock.now()), 1);
    const intervalEnded = await service.state(f.official.id, t, m);
    assert.equal(intervalEnded.phase, "ET_HALF_TIME", "interval expiry does not restart live play");
    assert.equal(intervalEnded.clockRunning, false);
    const second = await service.period(f.official.id, t, m, {
      command: "START_SECOND_HALF",
      expectedRevision: intervalEnded.revision,
    });
    assert.equal(second.phase, "ET_SECOND_HALF");
    assert.equal(second.periodNumber, 4);
    const equalizer = await service.recordEvent(f.official.id, t, m, {
      kind: "GOAL",
      commandKey: "extra-time-away-equalizer",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: second.revision,
    });
    f.clock.advance(300);
    const full = await service.period(f.official.id, t, m, {
      command: "FULL_TIME",
      expectedRevision: equalizer.revision,
    });
    assert.equal(full.phase, "FULL_TIME");
    assert.deepEqual(full.score, { home: 2, away: 2 });
    assert.equal(full.viewer.canRecordExtraTimeShootout, true);
    const windowEnd = new Date(full.knockoutDecisionDeadlineAt!);
    assert.equal(await expireRefereeBoards(db, windowEnd), 0);
    f.clock.advance(16 * 60);
    const review = await service.period(f.official.id, t, m, {
      command: "FULL_TIME",
      expectedRevision: full.revision,
      shootout: { home: 5, away: 4 },
    });
    assert.equal(review.report?.status, "SUBMITTED");
    assert.deepEqual(review.report?.shootout, { home: 5, away: 4 });
    assert.deepEqual(review.score, { home: 2, away: 2 });
    assert.equal(
      full.timeline.find((event) => event.commandKey === "extra-time-standard-goal")?.periodNumber,
      3,
    );
  } finally {
    await f.cleanup();
  }
});

test("voiding a golden goal reopens the same period and preserves report history through canonical seal", async (context) => {
  const f = await setup("KNOCKOUT", { halfDurationMinutes: 5, mode: "GOLDEN_GOAL" });
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const pending = await reachFullTime(f, { level: true });
    const store = createTournamentBoardStore(
      db,
      new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
    );
    // Both arguments are Board stores; these players have no TeamGame.
    const readRecords = createFixtureSportingRecords(db, store, store);
    const goals = async (userId: string) => {
      // The live read compares deadlines with the real date; this fixture runs on its own clock.
      context.mock.timers.enable({ apis: ["Date"], now: f.clock.now() });
      const { final, live } = await readRecords(userId).finally(() => context.mock.timers.reset());
      assert.equal(final.length + live.length, 1);
      return [...final, ...live][0]!.goals;
    };
    const service = new RefereeBoardService(
      store,
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    const live = await service.period(f.official.id, t, m, {
      command: "START_EXTRA_TIME",
      expectedRevision: pending.revision,
    });
    f.clock.advance(17);
    const before = await goals(f.players.home1.id);
    const goal = {
      kind: "GOAL",
      commandKey: "test-golden-goal",
      side: "HOME",
      playerUserId: f.players.home1.id,
      expectedRevision: live.revision,
    } as const;
    const stopped = await service.recordEvent(f.official.id, t, m, goal);
    assert.equal(stopped.phase, "FULL_TIME");
    assert.equal(stopped.clockRunning, false);
    assert.equal(await goals(f.players.home1.id), before + 1);
    assert.deepEqual(stopped.score, { home: 2, away: 1 });
    assert.equal((await service.recordEvent(f.official.id, t, m, goal)).revision, stopped.revision);
    const voided = {
      kind: "GOAL",
      commandKey: "void-test-golden-goal",
      side: "HOME",
      playerUserId: null,
      correctsEventId: stopped.viewer.canVoidGoldenGoal!,
      voidGoal: true,
      expectedRevision: stopped.revision,
    } as const;
    assert.ok(voided.correctsEventId);
    await assert.rejects(service.recordEvent(f.organizer.id, t, m, voided), /active official/i);
    f.clock.advance(12);
    const resumed = await service.recordEvent(f.official.id, t, m, voided);
    assert.equal(resumed.phase, "ET_FIRST_HALF");
    assert.equal(await goals(f.players.home1.id), before, "a voided goal is withdrawn");
    assert.equal(resumed.clockSeconds, stopped.clockSeconds);
    assert.deepEqual(resumed.score, { home: 1, away: 1 });
    assert.equal(resumed.report?.status, "RETURNED");
    assert.ok(
      resumed.report?.history.some((action) => action.reason?.includes(voided.correctsEventId)),
    );
    const final = await service.recordEvent(f.official.id, t, m, {
      ...goal,
      commandKey: "second-test-golden-goal",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: resumed.revision,
    });
    const sealed = await service.period(f.official.id, t, m, {
      command: "SEAL_REPORT",
      expectedRevision: final.revision,
    });
    assert.deepEqual(
      sealed.report?.history.map((action) => action.action),
      ["SUBMITTED", "RETURNED", "RESUBMITTED", "CONFIRMED"],
    );
    assert.equal(await db.officiatingEvent.count({ where: { id: voided.correctsEventId } }), 1);
    const result = await db.tournamentMatch.findUniqueOrThrow({ where: { id: m } });
    assert.equal(result.winnerEntryId, f.match.awayEntryId);
    assert.equal(result.homeScore, 1);
    assert.equal(result.awayScore, 2);
    assert.equal(await goals(f.players.home1.id), before);
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        ...voided,
        commandKey: "void-sealed-golden-goal",
        correctsEventId: final.viewer.canVoidGoldenGoal!,
        side: "AWAY",
        expectedRevision: sealed.revision,
      }),
    );
  } finally {
    await f.cleanup();
  }
});

test("individual kicks and a review void feed one canonical Tournament result", async () => {
  const f = await setup("KNOCKOUT", { halfDurationMinutes: 5, shootoutInitialKicks: 3 });
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const pending = await reachFullTime(f, { level: true });
    const service = new RefereeBoardService(
      createTournamentBoardStore(
        db,
        new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
      ),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
    );
    type Input = Parameters<typeof service.period>[3];
    const command = (
      expectedRevision: number,
      key: string,
      action: NonNullable<Input["shootoutCommand"]>["action"],
    ): Input => ({ command: "SHOOTOUT", expectedRevision, shootoutCommand: { key, action } });
    const start = command(pending.revision, "start-shootout", { kind: "START", firstSide: "HOME" });
    await assert.rejects(service.period(f.organizer.id, t, m, start), /active official/i);
    let state = await service.period(f.official.id, t, m, start);
    assert.equal(state.penaltySeries?.initialKicks, 3);
    assert.equal((await service.period(f.official.id, t, m, start)).revision, state.revision);
    for (let i = 0; i < 4; i++) {
      const home = i % 2 === 0;
      const input = command(state.revision, `test-kick-${i}`, {
        kind: "KICK",
        side: home ? "HOME" : "AWAY",
        playerId: home ? f.players.home1.id : f.players.away1.id,
        outcome: home ? "SCORED" : "MISSED",
      });
      state = await service.period(f.official.id, t, m, input);
      assert.equal((await service.period(f.official.id, t, m, input)).revision, state.revision);
    }
    assert.deepEqual(state.report?.shootout, { home: 2, away: 0 });
    assert.deepEqual(state.score, { home: 1, away: 1 });
    const earlier = await service.period(
      f.official.id,
      t,
      m,
      command(state.revision, "correct-earlier-kick", {
        kind: "CORRECT_KICK",
        correctsId: "test-kick-0",
        outcome: "SAVED",
      }),
    );
    assert.equal(earlier.report?.status, "RETURNED");
    assert.deepEqual(
      earlier.penaltySeries?.kicks.map((kick) => kick.id),
      ["test-kick-0", "test-kick-1", "test-kick-2", "test-kick-3"],
    );
    assert.deepEqual(earlier.penaltySeries?.goals, { HOME: 1, AWAY: 0 });
    state = await service.period(
      f.official.id,
      t,
      m,
      command(earlier.revision, "restore-earlier-kick", {
        kind: "CORRECT_KICK",
        correctsId: "test-kick-0",
        outcome: "SCORED",
      }),
    );
    assert.equal(state.report?.status, "SUBMITTED");
    const corrected = await service.period(
      f.official.id,
      t,
      m,
      command(state.revision, "void-latest-kick", {
        kind: "CORRECT_KICK",
        correctsId: "test-kick-3",
        outcome: "VOID",
      }),
    );
    assert.equal(corrected.report?.status, "RETURNED");
    assert.equal(corrected.penaltySeries?.nextSide, "AWAY");
    state = await service.period(
      f.official.id,
      t,
      m,
      command(corrected.revision, "replacement-kick", {
        kind: "KICK",
        side: "AWAY",
        playerId: f.players.away1.id,
        outcome: "SAVED",
      }),
    );
    assert.equal(state.report?.status, "SUBMITTED");
    const sealed = await service.period(f.official.id, t, m, {
      command: "SEAL_REPORT",
      expectedRevision: state.revision,
    });
    assert.deepEqual(
      sealed.report?.history.map((row) => row.action),
      ["SUBMITTED", "RETURNED", "RESUBMITTED", "RETURNED", "RESUBMITTED", "CONFIRMED"],
    );
    const ledger = (
      await db.officiatingMatch.findUniqueOrThrow({ where: { tournamentMatchId: m } })
    ).shootoutLedger;
    const events = (ledger as { records: { id: string; action: { outcome?: string } }[] }).records;
    assert.equal(events.find((event) => event.id === "test-kick-0")?.action.outcome, "SCORED");
    assert.equal(
      events.find((event) => event.id === "correct-earlier-kick")?.action.outcome,
      "SAVED",
    );
    const result = await db.tournamentMatch.findUniqueOrThrow({ where: { id: m } });
    assert.equal(result.winnerEntryId, f.match.homeEntryId);
    assert.equal(result.homeScore, 1);
    assert.equal(result.awayScore, 1);
    assert.equal(result.homePenalties, 2);
  } finally {
    await f.cleanup();
  }
});

test("device replay persists acceptance separately from ACK and only closed evidence resolves interrupted shootout", async () => {
  const f = await setup("KNOCKOUT", { halfDurationMinutes: 5, shootoutInitialKicks: 3 });
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const fullTime = await reachFullTime(f, { level: true });
    const service = new RefereeBoardService(
      createTournamentBoardStore(
        db,
        new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
      ),
      tournamentRefereeFixturePort(f.tournaments),
      f.clock.now,
      { enabled: true, results: tournamentOfficialResultWriter(f.tournaments) },
    );
    await assert.rejects(
      service.prepareDeviceRecording(f.outsider.id, t, m, {
        deviceId: "d441fb92-aeed-4e41-b878-ddeedbb68771",
        clientClockAnchor: f.clock.now().toISOString(),
        recoveryPublicKey: deviceRecoveryIdentity().recoveryPublicKey,
      }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    const session = await prepareTestDeviceRecording(
      service,
      f.official.id,
      t,
      m,
      "d441fb92-aeed-4e41-b878-ddeedbb68771",
      f.clock.now().toISOString(),
    );
    const startCommand = {
      kind: "PERIOD" as const,
      payload: {
        command: "SHOOTOUT" as const,
        expectedRevision: fullTime.revision,
        shootoutCommand: {
          key: "device-start-shootout-0001",
          action: { kind: "START" as const, firstSide: "HOME" as const },
        },
      },
    };
    const startReplay = {
      epoch: session.epoch,
      token: session.token,
      sequence: 1,
      idempotencyKey: "device-start-command-0001",
      payloadDigest: devicePayloadDigest(startCommand),
      recordedAt: f.clock.now().toISOString(),
      command: startCommand,
    };
    const started = await service.replayDeviceCommand(f.official.id, t, m, startReplay);
    const accepted = await db.officiatingDeviceRecording.findUniqueOrThrow({
      where: { id: session.epoch },
    });
    assert.equal(accepted.lastAcceptedSequence, 1);
    assert.equal(accepted.lastAcknowledgedSequence, 0, "command acceptance is not a flush ACK");
    assert.equal(accepted.state, "DIRTY_UNCONFIRMED");
    const retry = await service.replayDeviceCommand(f.official.id, t, m, startReplay);
    assert.equal(
      retry.revision,
      started.revision,
      "a dropped response retry does not reapply the command",
    );
    await assert.rejects(
      service.replayDeviceCommand(f.official.id, t, m, {
        ...startReplay,
        payloadDigest: "f".repeat(64),
      }),
      { code: "OFFICIATING_DEVICE_CONFLICT" },
    );

    f.clock.advance(60);
    const kickCommand = {
      kind: "PERIOD" as const,
      payload: {
        command: "SHOOTOUT" as const,
        expectedRevision: started.revision,
        shootoutCommand: {
          key: "device-first-kick-0001",
          action: {
            kind: "KICK" as const,
            side: "HOME" as const,
            playerId: f.players.home1.id,
            outcome: "SCORED" as const,
          },
        },
      },
    };
    const kickRecordedAt = new Date(new Date(session.serverClockAnchor).getTime() + 60_000);
    f.clock.advance(120);
    const acceptedAt = f.clock.now();
    const afterKick = await service.replayDeviceCommand(f.official.id, t, m, {
      epoch: session.epoch,
      token: session.token,
      sequence: 2,
      idempotencyKey: "device-kick-command-0001",
      payloadDigest: devicePayloadDigest(kickCommand),
      recordedAt: kickRecordedAt.toISOString(),
      command: kickCommand,
    });
    assert.deepEqual(afterKick.penaltySeries?.goals, { HOME: 1, AWAY: 0 });
    assert.equal(afterKick.lastShootoutActivityAt, acceptedAt.toISOString());
    const persisted = await db.officiatingMatch.findUniqueOrThrow({
      where: { tournamentMatchId: m },
      select: { shootoutLedger: true },
    });
    assert.equal(
      (persisted.shootoutLedger as { records: { at: string }[] }).records[0]?.at,
      kickRecordedAt.toISOString(),
    );

    // A duplicate sporting command in a fresh envelope can reconcile a receipt without counting as activity.
    f.clock.advance(60);
    const duplicate = await service.replayDeviceCommand(f.official.id, t, m, {
      epoch: session.epoch,
      token: session.token,
      sequence: 3,
      idempotencyKey: "device-duplicate-kick-0001",
      payloadDigest: devicePayloadDigest(kickCommand),
      recordedAt: f.clock.now().toISOString(),
      command: kickCommand,
    });
    assert.equal(duplicate.revision, afterKick.revision);
    assert.equal(duplicate.penaltySeries?.kicks.length, 1);
    assert.equal(duplicate.lastShootoutActivityAt, acceptedAt.toISOString());

    const cutoff = new Date(acceptedAt.getTime() + 30 * 60 * 1000);
    assert.equal(
      await service.expire({ type: "TOURNAMENT", tournamentId: t, matchId: m }, cutoff, "KNOCKOUT"),
      false,
    );
    assert.equal((await service.state(f.organizer.id, t, m)).shootoutInterruptedAt, null);

    const ack = await service.acknowledgeDeviceFlush(f.official.id, t, m, {
      epoch: session.epoch,
      token: session.token,
      acknowledgedSequence: 3,
      outboxRemainingCount: 0,
    });
    assert.equal(ack.syncState, "SYNCED");
    const closed = await service.closeDeviceRecording(f.official.id, t, m, {
      epoch: session.epoch,
      token: session.token,
      lastSequence: 3,
    });
    assert.equal(closed.syncState, "CLOSED");
    assert.equal(closed.closureReceipt?.lastSequence, 3);
    assert.equal(closed.closureReceipt?.boardRevision, afterKick.revision);
    const context = { type: "TOURNAMENT" as const, tournamentId: t, matchId: m };
    assert.equal(await service.expire(context, new Date(cutoff.getTime() - 1), "KNOCKOUT"), false);
    f.clock.advance(29 * 60);
    const interruptions = await Promise.all([
      service.expire(context, cutoff, "KNOCKOUT"),
      service.expire(context, cutoff, "KNOCKOUT"),
    ]);
    assert.equal(interruptions.filter(Boolean).length, 1);
    const interrupted = await service.state(f.organizer.id, t, m);
    assert.equal(interrupted.shootoutInterruptedAt, cutoff.toISOString());
    assert.deepEqual(interrupted.penaltySeries?.goals, { HOME: 1, AWAY: 0 });
    const result = await db.tournamentMatch.findUniqueOrThrow({ where: { id: m } });
    assert.equal(
      result.completedAt,
      null,
      "an interrupted partial shootout does not write a canonical winner",
    );
  } finally {
    await f.cleanup();
  }
});

test("organizer override is authorized, audited and revokes the original device token", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
    const state = await reachFullTime(f);
    const service = f.board();
    const session = await prepareTestDeviceRecording(
      service,
      f.official.id,
      t,
      m,
      "9bd252db-dbea-416d-a64e-ec4e9e68c304",
      f.clock.now().toISOString(),
    );
    await assert.rejects(
      service.overrideDeviceRecording(f.outsider.id, t, m, { reason: "Device was lost" }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    const before = await db.officiatingDeviceRecording.findUniqueOrThrow({
      where: { id: session.epoch },
    });
    await service.overrideDeviceRecording(f.organizer.id, t, m, {
      reason: "Original device was lost and cannot synchronize",
    });
    const after = await db.officiatingDeviceRecording.findUniqueOrThrow({
      where: { id: session.epoch },
    });
    assert.equal(after.state, "OVERRIDDEN");
    assert.equal(after.overrideByUserId, f.organizer.id);
    assert.equal(after.overrideReason, "Original device was lost and cannot synchronize");
    assert.notEqual(
      after.tokenDigest,
      before.tokenDigest,
      "override rotates the stored device credential digest",
    );
    const command = {
      kind: "PERIOD" as const,
      payload: { command: "FULL_TIME" as const, expectedRevision: state.revision },
    };
    await assert.rejects(
      service.replayDeviceCommand(f.official.id, t, m, {
        epoch: session.epoch,
        token: session.token,
        sequence: 1,
        idempotencyKey: "override-replay-device-command",
        payloadDigest: devicePayloadDigest(command),
        recordedAt: f.clock.now().toISOString(),
        command,
      }),
      { code: "OFFICIATING_FORBIDDEN" },
    );
    assert.equal(
      await db.officiatingDeviceCommandReceipt.count({ where: { recordingId: session.epoch } }),
      0,
    );
  } finally {
    await f.cleanup();
  }
});

test("a shootout accepts a named goalkeeper substitute only with frozen unspent entitlement", async () => {
  for (const used of [false, true]) {
    const f = await setup("KNOCKOUT", { substitutionLimit: 1 });
    try {
      const t = f.tournament.id;
      const m = f.match.id;
      const pending = await reachFullTime(f, {
        level: true,
        namedBench: true,
        useSubstitution: used,
      });
      const service = new RefereeBoardService(
        createTournamentBoardStore(
          db,
          new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
        ),
        tournamentRefereeFixturePort(f.tournaments),
        f.clock.now,
      );
      type Input = Parameters<typeof service.period>[3];
      const act = (
        rev: number,
        key: string,
        action: NonNullable<Input["shootoutCommand"]>["action"],
      ) =>
        service.period(f.official.id, t, m, {
          command: "SHOOTOUT",
          expectedRevision: rev,
          shootoutCommand: { key, action },
        });
      await db.tournament.update({
        where: { id: t },
        data: { extraTimeRules: { ...pending.rules!.extraTime!, substitutionLimit: 4 } },
      });
      const started = await act(pending.revision, "keeper-test-start", {
        kind: "START",
        firstSide: "HOME",
      });
      assert.deepEqual(started.penaltySeries?.replacements.HOME, used ? [] : [f.players.home2.id]);
      const keeper = await act(started.revision, "record-current-keeper", {
        kind: "KEEPER",
        side: "HOME",
        playerId: used ? f.players.home2.id : f.players.home1.id,
      });
      const replacement = act(keeper.revision, "replace-injured-keeper", {
        kind: "REPLACE_KEEPER",
        side: "HOME",
        playerId: used ? f.players.home1.id : f.players.home2.id,
      });
      if (used) {
        await assert.rejects(replacement, /entitled named substitute/);
      } else {
        const replaced = await replacement;
        assert.equal(replaced.penaltySeries?.keepers.HOME, f.players.home2.id);
        assert.deepEqual(replaced.penaltySeries?.eligible.HOME, [f.players.home2.id]);
        assert.deepEqual(replaced.penaltySeries?.replacements.HOME, []);
      }
    } finally {
      await f.cleanup();
    }
  }
});
