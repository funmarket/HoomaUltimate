import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { RefereeBoardService } from "../apps/api/src/modules/officiating/application/referee-board.service.js";
import { PrismaRefereeBoardStore } from "../apps/api/src/modules/officiating/infrastructure/prisma-referee-board.store.js";
import { PrismaRefereeRosterReader } from "../apps/api/src/modules/officiating/infrastructure/prisma-referee-roster.reader.js";
import { tournamentRefereeFixturePort } from "../apps/api/src/bootstrap/referee-board-ports.js";
import { TournamentService } from "../apps/api/src/modules/tournaments/application/tournament.service.js";
import { PrismaTournamentRepository } from "../apps/api/src/modules/tournaments/infrastructure/prisma-tournament.repository.js";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for Referee Board tests");

const db = getDatabaseClient();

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

async function setup() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const organizer = await db.user.create({ data: {} });
  const official = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  await db.userPresentation.create({
    data: { userId: official.id, username: `ref-${suffix}`, displayName: "Amine B." },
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
  const tournaments = new TournamentService(new PrismaTournamentRepository(db), {
    canManageTeamEvents: async (teamId, userId) => managerOf.get(teamId) === userId,
    publicIdentities: async (teamIds) =>
      [teams.home, teams.away]
        .filter((team) => teamIds.includes(team.id))
        .map((team) => ({ id: team.id, name: team.name, badgeUrl: null })),
  });
  const tournament = await tournaments.create(organizer.id, {
    name: `Referee cup ${suffix}`,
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
      new PrismaRefereeRosterReader(db),
      now,
    );
  return {
    tournaments,
    tournament,
    match,
    organizer,
    official,
    outsider,
    players,
    teams,
    clock,
    board,
    async cleanup() {
      await db.tournament.delete({ where: { id: tournament.id } }).catch(() => undefined);
      await db.teamPlayer.deleteMany({ where: { teamId: { in: [teams.home.id, teams.away.id] } } });
      await db.team.deleteMany({ where: { id: { in: [teams.home.id, teams.away.id] } } });
      await db.user.deleteMany({
        where: {
          id: {
            in: [
              organizer.id,
              official.id,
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

test("Referee Board journey: appointment, kickoff, clock, stoppage, events, periods, no Tournament write", async () => {
  const f = await setup();
  try {
    const t = f.tournament.id;
    const m = f.match.id;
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
      {
        code: "OFFICIATING_FORBIDDEN",
      },
    );
    state = await service.setActivation(f.organizer.id, t, m, {
      enabled: true,
      expectedRevision: 0,
    });
    assert.equal(state.enabled, true);
    assert.equal(state.revision, 1);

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
    assert.equal(
      state.assignment?.officialName,
      "Amine B.",
      "the canonical presentation name, nothing private",
    );
    const pendingView = await service.state(f.official.id, t, m);
    assert.equal(pendingView.viewer.role, "PENDING_OFFICIAL");
    assert.equal(pendingView.viewer.canControl, false);
    await assert.rejects(
      service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: 2 }),
      {
        code: "OFFICIATING_FORBIDDEN",
      },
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

    // One authorized official per fixture: a second appointment is refused while one is active.
    await assert.rejects(
      service.appoint(f.organizer.id, t, m, { mode: "SELF", expectedRevision: 3 }),
      { code: "OFFICIATING_ASSIGNMENT_CONFLICT" },
    );

    // Kickoff is an explicit command. Nothing starts on its own.
    state = await service.state(f.official.id, t, m);
    assert.equal(state.phase, "READY");
    assert.equal(state.clockSeconds, 0);
    f.clock.advance(3600);
    assert.equal(
      (await service.state(f.official.id, t, m)).phase,
      "READY",
      "time passing does not kick off",
    );

    state = await service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: 3 });
    assert.equal(state.phase, "FIRST_HALF");
    assert.equal(state.clockRunning, true);
    await assert.rejects(
      service.period(f.official.id, t, m, { command: "KICKOFF", expectedRevision: state.revision }),
      {
        code: "OFFICIATING_INVALID_TRANSITION",
      },
    );

    // The authoritative anchor: 90 seconds later the clock reads 90, and a fresh service (a reload) agrees.
    f.clock.advance(90);
    assert.equal((await service.state(f.official.id, t, m)).clockSeconds, 90);
    assert.equal(
      (await f.board().state(f.official.id, t, m)).clockSeconds,
      90,
      "reload recovers the same clock",
    );

    // Stoppage stopwatch: the match clock keeps running during the stoppage.
    state = await service.stoppage(f.official.id, t, m, {
      command: "START",
      expectedRevision: state.revision,
    });
    assert.ok(state.stoppage, "a stoppage is running");
    f.clock.advance(40);
    state = await service.state(f.official.id, t, m);
    assert.equal(state.clockSeconds, 130, "the running clock is not paused by the stoppage");
    assert.equal(state.stoppage?.accumulatedSeconds, 40);
    await assert.rejects(
      service.stoppage(f.official.id, t, m, { command: "START", expectedRevision: state.revision }),
      {
        code: "OFFICIATING_STOPPAGE_CONFLICT",
      },
    );
    state = await service.stoppage(f.official.id, t, m, {
      command: "END",
      expectedRevision: state.revision,
    });
    assert.equal(state.stoppage, null);

    // Goal: persisted once; a retry with the same command key returns the stored event, not a duplicate.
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

    // A player outside the side's active roster is refused.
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

    // A foul, then one card linked to it: the foul counts once.
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "FOUL",
      commandKey: "foul-away-000001",
      side: "AWAY",
      playerUserId: f.players.away1.id,
      expectedRevision: retried.revision,
    });
    const foul = state.timeline.find((event) => event.kind === "FOUL")!;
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

    // Substitution: both players must be on the side's active roster; the outgoing and incoming must differ.
    state = await service.recordEvent(f.official.id, t, m, {
      kind: "SUB",
      commandKey: "sub-home-000001",
      side: "HOME",
      playerUserId: f.players.home1.id,
      incomingUserId: f.players.home2.id,
      expectedRevision: state.revision,
    });
    assert.equal(state.timeline.find((event) => event.kind === "SUB")?.incomingName, null);
    await assert.rejects(
      service.recordEvent(f.official.id, t, m, {
        kind: "SUB",
        commandKey: "sub-home-000002",
        side: "HOME",
        playerUserId: f.players.home2.id,
        incomingUserId: f.players.benchOutsider.id,
        expectedRevision: state.revision,
      }),
      { code: "OFFICIATING_PARTICIPANT_INVALID" },
    );

    // Provisional score comes from goals only: 1-0 here, and nothing has been written to the fixture yet.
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
    const state = await service.state(f.organizer.id, t, m);
    assert.equal(state.enabled, false);
    assert.equal(state.phase, "READY");
    assert.equal(state.score.home, 0, "no provisional score is invented when the Board is off");
  } finally {
    await f.cleanup();
  }
});
