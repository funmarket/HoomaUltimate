import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { TeamGameLifecycleService } from "../apps/api/src/modules/teams/application/team-game-lifecycle.service.js";
import { completeFinishedTeamGames } from "../apps/worker/src/teams/team-game-completion.js";
import { PrismaTeamGameOfficialResultWriter } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-official-result.writer.js";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";

const db = getDatabaseClient();

test("a Coach cancels an unstarted game, closing its proposals and invitations; finished games complete on their own", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const bystander = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `lc-h-${suffix}`, name: "Life Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `lc-a-${suffix}`, name: "Life Away", createdByUserId: awayCoach.id },
  });
  const makeGame = async (data: { scheduledAt: Date | null; endsAt?: Date }) => {
    const challenge = await db.teamChallenge.create({
      data: {
        challengerTeamId: home.id,
        challengedTeamId: away.id,
        createdByUserId: homeCoach.id,
        format: "FIVE_V_FIVE",
        status: "ACCEPTED",
      },
    });
    return db.teamGame.create({
      data: {
        challengeId: challenge.id,
        format: "FIVE_V_FIVE",
        homeTeamId: home.id,
        awayTeamId: away.id,
        status: data.scheduledAt ? "CONFIRMED" : "SCHEDULING",
        scheduledAt: data.scheduledAt,
        endsAt: data.endsAt ?? null,
      },
    });
  };
  const HOUR = 60 * 60 * 1000;
  const unstarted = await makeGame({ scheduledAt: new Date(Date.now() + 24 * HOUR) });
  const started = await makeGame({ scheduledAt: new Date(Date.now() - HOUR) });
  const proposal = await db.teamGameScheduleProposal.create({
    data: {
      gameId: unstarted.id,
      proposedByTeamId: home.id,
      proposedByUserId: homeCoach.id,
      startsAt: new Date(Date.now() + 48 * HOUR),
      endsAt: new Date(Date.now() + 49 * HOUR),
    },
  });
  const guest = await db.user.create({ data: {} });
  const invite = await db.teamGameGuestInvite.create({
    data: {
      gameId: unstarted.id,
      teamId: home.id,
      side: "HOME",
      invitedUserId: guest.id,
      invitedByUserId: homeCoach.id,
    },
  });

  const coachOf = new Map([
    [home.id, homeCoach.id],
    [away.id, awayCoach.id],
  ]);
  const service = new TeamGameLifecycleService(new PrismaTeamGameLifecycleRepository(db), {
    canViewTeam: async (userId, teamId) =>
      coachOf.get(teamId) === userId || userId === bystander.id,
    requireCoach: async (userId, teamId) => {
      if (coachOf.get(teamId) !== userId)
        throw new TeamError(403, "TEAM_COACH_REQUIRED", "Coach required");
    },
  });
  const code = (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );

  assert.equal(await code(() => service.cancel(bystander.id, unstarted.id)), "TEAM_COACH_REQUIRED");
  assert.equal(await code(() => service.cancel(homeCoach.id, started.id)), "TEAM_GAME_STARTED");
  assert.deepEqual(await service.cancel(awayCoach.id, unstarted.id), { cancelled: true });
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: unstarted.id } })).status,
    "CANCELLED",
  );
  assert.equal(
    (await db.teamGameScheduleProposal.findUniqueOrThrow({ where: { id: proposal.id } })).status,
    "WITHDRAWN",
  );
  assert.equal(
    (await db.teamGameGuestInvite.findUniqueOrThrow({ where: { id: invite.id } })).status,
    "CANCELLED",
  );
  assert.equal(await code(() => service.cancel(homeCoach.id, unstarted.id)), "TEAM_GAME_CLOSED");

  const status = async (id: string) =>
    (await db.teamGame.findUniqueOrThrow({ where: { id } })).status;
  // Completion follows the shared matchday window: kickoff (or end) plus the close delay.
  const finished = await makeGame({ scheduledAt: new Date(Date.now() - 10 * HOUR) });
  const stillOpen = await makeGame({
    scheduledAt: new Date(Date.now() - 10 * HOUR),
    endsAt: new Date(Date.now() - 2 * HOUR),
  });
  // A reschedule accepted between the Worker's read and write must keep the game open.
  await db.teamGame.update({
    where: { id: finished.id },
    data: { scheduledAt: new Date(Date.now() + 5 * HOUR) },
  });
  await completeFinishedTeamGames(db);
  assert.equal(await status(finished.id), "CONFIRMED");
  await db.teamGame.update({
    where: { id: finished.id },
    data: { scheduledAt: new Date(Date.now() - 10 * HOUR) },
  });
  await completeFinishedTeamGames(db);
  assert.equal(await status(finished.id), "COMPLETED");
  assert.equal(await status(stillOpen.id), "CONFIRMED");
  assert.equal(await status(started.id), "CONFIRMED");
  assert.equal(await status(unstarted.id), "CANCELLED");
});

test("A tracked TeamGame waits for both its confirmed report and stored official result", async (t) => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `off-h-${suffix}`, name: "Officiated Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `off-a-${suffix}`, name: "Officiated Away", createdByUserId: awayCoach.id },
  });
  const HOUR = 60 * 60 * 1000;
  const makeGame = async () => {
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
        status: "CONFIRMED",
        scheduledAt: new Date(Date.now() - 10 * HOUR),
      },
    });
    return { game, challenge };
  };
  const { game, challenge } = await makeGame();
  t.after(async () => {
    await db.$transaction([
      db.officiatingMatch.deleteMany({ where: { teamGameId: game.id } }),
      db.teamGameOfficialResult.deleteMany({ where: { gameId: game.id } }),
      db.teamGame.delete({ where: { id: game.id } }),
      db.teamChallenge.delete({ where: { id: challenge.id } }),
      db.team.deleteMany({ where: { id: { in: [home.id, away.id] } } }),
      db.user.deleteMany({ where: { id: { in: [homeCoach.id, awayCoach.id] } } }),
    ]);
  });

  // A Referee Board for this TeamGame, kicked off nine hours ago, still in the first half.
  const board = await db.officiatingMatch.create({
    data: {
      teamGameId: game.id,
      enabled: true,
      phase: "FIRST_HALF",
      kickedOffAt: new Date(Date.now() - 9 * HOUR),
      rulesRevision: 1,
      periodSeconds: 1800,
      periodStartedAt: new Date(Date.now() - 9 * HOUR),
    },
  });
  // The Worker defers an actively officiated game and reports it.
  const first = await completeFinishedTeamGames(db);
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: game.id } })).status,
    "CONFIRMED",
  );
  assert.ok(first.deferred >= 1);
  // A board cannot be deleted out from under its TeamGame: the TeamGame cannot be removed while the board exists.
  await assert.rejects(
    () => db.teamGame.delete({ where: { id: game.id } }),
    /OfficiatingMatch_teamGameId_fkey|foreign key/i,
  );
  // Full time is not an official result: a tracked game stays open with no report, and with a submitted report.
  await db.officiatingMatch.update({
    where: { id: board.id },
    data: { phase: "FULL_TIME", periodStartedAt: null, elapsedBeforePeriodSeconds: 1800 },
  });
  const statusOf = async () =>
    (await db.teamGame.findUniqueOrThrow({ where: { id: game.id } })).status;
  await completeFinishedTeamGames(db);
  assert.equal(await statusOf(), "CONFIRMED");
  const reportBase = {
    officiatingMatchId: board.id,
    submittedByUserId: homeCoach.id,
    boardRevision: 1,
    homeScore: 1,
    awayScore: 0,
    firstHalfStoppageSeconds: 0,
    secondHalfStoppageSeconds: 0,
    eventCount: 1,
    factsDigest: "digest",
  };
  const report = await db.officiatingReport.create({
    data: { ...reportBase, status: "SUBMITTED" },
  });
  await completeFinishedTeamGames(db);
  assert.equal(await statusOf(), "CONFIRMED");
  // Confirm the report before storing the Teams result to exercise the partial state.
  await db.officiatingReport.update({
    where: { id: report.id },
    data: { status: "CONFIRMED", confirmedByUserId: awayCoach.id, confirmedAt: new Date() },
  });
  // A confirmed report without the Teams official result is a partial state: the game still waits.
  await completeFinishedTeamGames(db);
  assert.equal(await statusOf(), "CONFIRMED");
  const unrelatedResult = await db.teamGameOfficialResult.create({
    data: {
      gameId: game.id,
      reportRef: `other-report-${suffix}`,
      homeScore: 1,
      awayScore: 0,
      recordedByUserId: homeCoach.id,
    },
  });
  assert.ok((await completeFinishedTeamGames(db)).deferred >= 1);
  assert.equal(await statusOf(), "CONFIRMED");
  await db.teamGameOfficialResult.delete({ where: { id: unrelatedResult.id } });

  await new PrismaTeamGameOfficialResultWriter(db).record({
    gameId: game.id,
    reportRef: report.id,
    homeScore: report.homeScore,
    awayScore: report.awayScore,
    recordedByUserId: awayCoach.id,
    facts: [],
  });
  await completeFinishedTeamGames(db);
  assert.equal(await statusOf(), "COMPLETED");
});
