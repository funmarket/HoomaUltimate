import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameOfficialResultWriter } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-official-result.writer.js";
import type { TeamGameOfficialResultInput } from "../apps/api/src/modules/teams/application/team-game-official-result.writer.js";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";
import { TeamGameLifecycleService } from "../apps/api/src/modules/teams/application/team-game-lifecycle.service.js";
import { PrismaTeamGameLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";
import { createTeamSeasonStatistics } from "../apps/api/src/modules/teams/application/team-season-statistics.js";
import { createFixtureSportingRecords } from "../apps/api/src/bootstrap/fixture-sporting-records.js";
import { PrismaRefereeBoardStore } from "../apps/api/src/modules/officiating/infrastructure/prisma-referee-board.store.js";

const db = getDatabaseClient();
const writer = new PrismaTeamGameOfficialResultWriter(db);

async function code(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (error) {
    if (error instanceof TeamError) return error.code;
    throw error;
  }
}

async function setup(t: TestContext, status: "CONFIRMED" | "SCHEDULING" = "CONFIRMED") {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const homeStarter = await db.user.create({ data: {} });
  const awayStarter = await db.user.create({ data: {} });
  const referee = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `res-h-${suffix}`, name: "Result Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `res-a-${suffix}`, name: "Result Away", createdByUserId: awayCoach.id },
  });
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: homeCoach.id,
      format: "FIVE_V_FIVE",
      status: "ACCEPTED",
    },
  });
  const game = await db.teamGame.create({
    data: {
      challengeId: challenge.id,
      format: "FIVE_V_FIVE",
      homeTeamId: home.id,
      awayTeamId: away.id,
      status,
      scheduledAt: new Date(Date.now() - 10 * 60 * 60 * 1000),
    },
  });
  t.after(async () => {
    await db.$transaction([
      db.teamGameOfficialResult.deleteMany({ where: { gameId: game.id } }),
      db.teamGame.delete({ where: { id: game.id } }),
      db.teamChallenge.delete({ where: { id: challenge.id } }),
      db.team.deleteMany({ where: { id: { in: [home.id, away.id] } } }),
      db.user.deleteMany({
        where: {
          id: {
            in: [homeCoach, awayCoach, homeStarter, awayStarter, referee, outsider].map(
              (user) => user.id,
            ),
          },
        },
      }),
    ]);
  });

  await db.teamGameParticipant.createMany({
    data: [
      {
        gameId: game.id,
        teamId: home.id,
        side: "HOME",
        userId: homeStarter.id,
        source: "TEAM_PLAYER",
        selectedByUserId: homeCoach.id,
      },
      {
        gameId: game.id,
        teamId: away.id,
        side: "AWAY",
        userId: awayStarter.id,
        source: "TEAM_PLAYER",
        selectedByUserId: awayCoach.id,
      },
    ],
  });
  const input = (over: Partial<TeamGameOfficialResultInput> = {}): TeamGameOfficialResultInput => ({
    gameId: game.id,
    homeScore: 2,
    awayScore: 1,
    reportRef: `report-${suffix}`,
    recordedByUserId: referee.id,
    facts: [
      {
        userId: homeStarter.id,
        role: "PLAYER",
        side: "HOME",
        appearance: true,
        goals: 2,
        yellowCards: 0,
        redCards: 0,
        fouls: 1,
      },
      {
        userId: awayStarter.id,
        role: "PLAYER",
        side: "AWAY",
        appearance: true,
        goals: 1,
        yellowCards: 1,
        redCards: 0,
        fouls: 0,
      },
      {
        userId: referee.id,
        role: "REFEREE",
        side: null,
        appearance: false,
        goals: 0,
        yellowCards: 0,
        redCards: 0,
        fouls: 0,
      },
    ],
    ...over,
  });
  return {
    game,
    home,
    away,
    homeCoach,
    awayCoach,
    homeStarter,
    awayStarter,
    referee,
    outsider,
    input,
  };
}

test("A confirmed TeamGame stores one official result with its facts; a replay of the same report adds nothing", async (t) => {
  const f = await setup(t);
  assert.equal(await writer.record(f.input()), "RECORDED");
  assert.equal(await writer.record(f.input()), "REPLAYED");
  const stored = await db.teamGameOfficialResult.findFirstOrThrow({
    where: { gameId: f.game.id },
    include: { facts: true },
  });
  assert.equal(stored.homeScore, 2);
  assert.equal(stored.awayScore, 1);
  assert.equal(stored.facts.length, 3);
  const playerFouls = stored.facts.find((fact) => fact.userId === f.homeStarter.id);
  assert.equal(playerFouls?.fouls, 1);
  const refereeFact = stored.facts.find((fact) => fact.role === "REFEREE");
  assert.equal(refereeFact?.side, null);
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: f.game.id } }), 1);
});

test("A result is refused until its game is confirmed, when another result already exists, when a report is reused, and when a player fact names no participant", async (t) => {
  const scheduling = await setup(t, "SCHEDULING");
  assert.equal(await code(() => writer.record(scheduling.input())), "TEAM_GAME_NOT_CONFIRMED");
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: scheduling.game.id } }), 0);

  const f = await setup(t);
  assert.equal(await writer.record(f.input()), "RECORDED");
  // A different report cannot replace the recorded result of this game.
  assert.equal(
    await code(() => writer.record(f.input({ reportRef: "another-report", homeScore: 3 }))),
    "TEAM_GAME_RESULT_ALREADY_RECORDED",
  );
  // A report reference already used by one game cannot produce a result for another.
  const other = await setup(t);
  assert.equal(
    await code(() => writer.record(other.input({ reportRef: f.input().reportRef }))),
    "TEAM_GAME_REPORT_REFERENCE_USED",
  );
  // A player fact for a user who is not a participant on that side is refused and nothing is stored.
  const bad = await setup(t);
  assert.equal(
    await code(() =>
      writer.record(
        bad.input({
          facts: [
            {
              userId: bad.outsider.id,
              role: "PLAYER",
              side: "HOME",
              appearance: true,
              goals: 1,
              yellowCards: 0,
              redCards: 0,
              fouls: 0,
            },
          ],
        }),
      ),
    ),
    "TEAM_GAME_FACT_NOT_PARTICIPANT",
  );
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: bad.game.id } }), 0);
});

test("The official result cannot be removed through its game", async (t) => {
  const f = await setup(t);
  await writer.record(f.input());
  await assert.rejects(
    () => db.teamGame.delete({ where: { id: f.game.id } }),
    /TeamGameOfficialResult_gameId_fkey|foreign key/i,
  );
});

test("A replay is compared on every fact, and an identical replay stays idempotent after the game completes", async (t) => {
  const f = await setup(t);
  assert.equal(await writer.record(f.input()), "RECORDED");
  // The same report reference with a changed sporting fact is a different report: refused, nothing rewritten.
  const altered = f
    .input()
    .facts.map((fact) =>
      fact.userId === f.homeStarter.id ? { ...fact, goals: fact.goals + 1 } : fact,
    );
  assert.equal(
    await code(() => writer.record(f.input({ facts: altered }))),
    "TEAM_GAME_RESULT_REPLAY_MISMATCH",
  );
  const stored = await db.teamGameOfficialResult.findFirstOrThrow({
    where: { gameId: f.game.id },
    include: { facts: true },
  });
  assert.equal(stored.facts.find((fact) => fact.userId === f.homeStarter.id)?.goals, 2);
  // After the worker completes the game, the identical report is still a no-op.
  await db.teamGame.update({ where: { id: f.game.id }, data: { status: "COMPLETED" } });
  assert.equal(await writer.record(f.input()), "REPLAYED");
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: f.game.id } }), 1);
});

test("Coach agreement completes unofficial history without adding official Team or player statistics", async (t) => {
  const f = await setup(t);
  const teams = new PrismaTeamRepository(db);
  const lifecycle = new TeamGameLifecycleService(new PrismaTeamGameLifecycleRepository(db), {
    canViewTeam: async () => false,
    requireCoach: async () => {
      throw new Error("Cancellation access is unused");
    },
  });
  await db.teamResponsibilityAssignment.createMany({
    data: [
      { teamId: f.home.id, userId: f.homeCoach.id, role: "COACH" },
      { teamId: f.away.id, userId: f.awayCoach.id, role: "COACH" },
    ],
  });
  const historyChallenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: f.home.id,
      challengedTeamId: f.away.id,
      createdByUserId: f.homeCoach.id,
      format: "FIVE_V_FIVE",
      status: "ACCEPTED",
    },
  });
  const history = await db.teamGame.create({
    data: {
      challengeId: historyChallenge.id,
      homeTeamId: f.home.id,
      awayTeamId: f.away.id,
      scheduledAt: new Date(Date.now() + 60_000),
      format: "FIVE_V_FIVE",
      status: "CONFIRMED",
      participants: {
        create: {
          teamId: f.home.id,
          side: "HOME",
          userId: f.homeStarter.id,
          source: "TEAM_PLAYER",
          selectedByUserId: f.homeCoach.id,
        },
      },
    },
  });
  const propose = (user: string, revision: number, home: number, away: number) =>
    lifecycle.saveUnofficial(user, history.id, { command: "PROPOSE", revision, home, away });
  const confirm = (user: string, revision: number) =>
    lifecycle.saveUnofficial(user, history.id, { command: "CONFIRM", revision });
  assert.throws(() => propose(f.homeCoach.id, 0, -1, 0));
  assert.equal(await code(() => propose(f.homeCoach.id, 0, 8, 3)), "TEAM_GAME_RESULT_CONFLICT");
  await db.teamGame.update({
    where: { id: history.id },
    data: { scheduledAt: f.game.scheduledAt },
  });
  assert.equal(await code(() => propose(f.outsider.id, 0, 8, 3)), "TEAM_COACH_REQUIRED");
  assert.equal((await propose(f.homeCoach.id, 0, 8, 3)).revision, 1);
  assert.equal((await teams.publicFixture("game", history.id))?.unofficialScore, undefined);
  assert.equal(await code(() => confirm(f.homeCoach.id, 1)), "TEAM_GAME_RESULT_OPPONENT_REQUIRED");
  assert.equal((await propose(f.awayCoach.id, 1, 7, 3)).revision, 2);
  assert.equal(await code(() => confirm(f.homeCoach.id, 1)), "TEAM_GAME_RESULT_CONFLICT");

  await db.teamGameOfficiatingAgreement.create({
    data: {
      gameId: history.id,
      refereeUserId: f.referee.id,
      reviewerUserId: f.outsider.id,
      awayApprovedBy: f.awayCoach.id,
    },
  });
  try {
    assert.equal(await code(() => confirm(f.homeCoach.id, 2)), "TEAM_GAME_RESULT_CONFLICT");
  } finally {
    await db.teamGameOfficiatingAgreement.delete({ where: { gameId: history.id } });
  }
  const outcomes = await Promise.all([
    code(() => confirm(f.homeCoach.id, 2)),
    code(() => confirm(f.homeCoach.id, 2)),
  ]);
  assert.deepEqual(outcomes.sort(), ["TEAM_GAME_RESULT_CONFLICT", null]);
  const fixture = await teams.publicFixture("game", history.id);
  assert.equal(fixture?.status, "COMPLETED");
  assert.equal(fixture?.score, null);
  assert.deepEqual(fixture?.unofficialScore, { home: 7, away: 3 });
  assert.equal(
    await code(() => writer.record(f.input({ gameId: history.id, facts: [] }))),
    "TEAM_GAME_NOT_CONFIRMED",
  );

  assert.equal(await writer.record(f.input()), "RECORDED");
  await db.teamGame.update({ where: { id: f.game.id }, data: { status: "COMPLETED" } });
  const statistics = createTeamSeasonStatistics(
    (cursor, live, filters) =>
      teams.publicFixtures(cursor, live, { ...filters, teamId: f.home.id }),
    async () => ({ items: [], nextCursor: null }),
    async () => [f.home.id, f.away.id],
  );
  const team = await statistics.forTeam(f.home.id, {});
  assert.equal(team?.played, 1);
  assert.equal(team?.goalsFor, 2);
  assert.equal(team?.goalsAgainst, 1);
  assert.equal(team?.points, 3);
  const arena = await statistics.table({});
  assert.equal(arena.items.find((row) => row.team.id === f.home.id)?.played, 1);
  const board = new PrismaRefereeBoardStore(db);
  const records = await createFixtureSportingRecords(db, board, board)(f.homeStarter.id);
  assert.deepEqual(
    records?.final.map(({ matchId, goals }) => ({ matchId, goals })),
    [{ matchId: f.game.id, goals: 2 }],
  );
});
