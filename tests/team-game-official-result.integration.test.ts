import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameOfficialResultWriter } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-official-result.writer.js";
import type { TeamGameOfficialResultInput } from "../apps/api/src/modules/teams/application/team-game-official-result.writer.js";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";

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
  return { game, homeStarter, awayStarter, referee, outsider, input };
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
